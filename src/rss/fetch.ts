/** Network side of the RSS pipeline. Uses only the global fetch / URL / btoa. */

import { parseFeed, type ParsedEntry } from "./parse";

export interface FeedFetchResult {
  status: number;
  etag: string;
  lastModified: string;
  body: string;
  title: string;
  siteUrl: string;
  entries: ParsedEntry[];
}

export interface ArticleFetchResult {
  url: string;
  body: string;
  mime: string;
}

export interface ImageFetchResult {
  base64: string;
  mime: string;
}

function header(response: Response, name: string): string {
  try {
    return response.headers.get(name) ?? "";
  } catch {
    return "";
  }
}

/** GET a feed, sending conditional headers and honouring 304. */
export async function fetchFeed(
  url: string,
  etag?: string,
  lastModified?: string,
  timeoutMs = 15_000,
): Promise<FeedFetchResult> {
  const headers: Record<string, string> = { Accept: "application/rss+xml, application/atom+xml, application/json, text/xml, */*" };
  if (etag) headers["If-None-Match"] = etag;
  if (lastModified) headers["If-Modified-Since"] = lastModified;
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
  const meta = {
    status: response.status,
    etag: header(response, "etag"),
    lastModified: header(response, "last-modified"),
  };
  if (response.status === 304) {
    return { ...meta, body: "", title: "", siteUrl: "", entries: [] };
  }
  if (!response.ok) {
    throw new Error(`feed request failed: ${response.status} ${url}`);
  }
  const body = await response.text();
  const feed = parseFeed(body, response.url || url);
  return { ...meta, body, title: feed.title, siteUrl: feed.siteUrl, entries: feed.entries };
}

/** Second request for an Atom `<content src="..."/>` or an article link. */
export async function fetchArticle(url: string, timeoutMs = 20_000): Promise<ArticleFetchResult> {
  const response = await fetch(url, {
    headers: { Accept: "text/html, text/markdown, text/plain, */*" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    throw new Error(`article request failed: ${response.status} ${url}`);
  }
  return {
    url: response.url || url,
    body: await response.text(),
    mime: header(response, "content-type").split(";")[0]?.trim() ?? "",
  };
}

/** Images are fetched as bytes here; the Rust module is the only writer. */
export async function fetchImageBase64(
  url: string,
  timeoutMs = 15_000,
): Promise<ImageFetchResult> {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) {
    throw new Error(`image request failed: ${response.status} ${url}`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  return {
    base64: bytesToBase64(bytes),
    mime: header(response, "content-type").split(";")[0]?.trim() ?? "",
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 8192;
  for (let index = 0; index < bytes.length; index += chunk) {
    const part = bytes.subarray(index, index + chunk);
    let text = "";
    for (const byte of part) text += String.fromCharCode(byte);
    binary += text;
  }
  return btoa(binary);
}

/** Small worker pool: feed refreshes must not open dozens of sockets at once. */
export async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  if (items.length === 0) return results;
  const workers = Math.max(1, Math.min(limit, items.length));
  let next = 0;
  await Promise.all(
    Array.from({ length: workers }, async () => {
      while (next < items.length) {
        const index = next++;
        results[index] = await worker(items[index]!, index);
      }
    }),
  );
  return results;
}

/**
 * Download the images of an article body and rewrite their `src` to the
 * absolute local path the Rust store returns. Only `<img>` sources count:
 * scripts and other `src=` attributes are not images. Failed images keep
 * their original URL so the reader still shows something when offline.
 */
export async function cacheArticleImages(
  html: string,
  articleUrl: string,
  saveImage: (url: string, base64: string, mime: string) => { path: string } | null,
  concurrency = 4,
): Promise<string> {
  if (!html) return html;
  const found = new Map<string, string>();
  const img = /<img\b[^>]*>/gi;
  const srcAttr = /\bsrc\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i;
  let tag: RegExpExecArray | null;
  while ((tag = img.exec(html)) !== null) {
    const attr = srcAttr.exec(tag[0]);
    if (!attr) continue;
    const value = attr[2] ?? attr[3] ?? attr[4] ?? "";
    if (!value || /^(data:|blob:|file:|asset:)/i.test(value)) continue;
    let resolved: string;
    try {
      resolved = new URL(value, articleUrl).toString();
    } catch {
      continue;
    }
    if (/^https?:/i.test(resolved)) found.set(resolved, value);
  }

  const urls = [...found.keys()];
  const cached = await mapWithConcurrency(urls, concurrency, async (url) => {
    try {
      const image = await fetchImageBase64(url);
      if (!/^image\//i.test(image.mime)) return url;
      const saved = saveImage(url, image.base64, image.mime);
      return saved?.path ?? url;
    } catch {
      return url;
    }
  });

  let result = html;
  urls.forEach((url, index) => {
    const local = cached[index]!;
    if (local === url) return;
    const original = found.get(url)!;
    result = result.split(`"${original}"`).join(`"${local}"`);
    result = result.split(`'${original}'`).join(`'${local}'`);
  });
  return result;
}
