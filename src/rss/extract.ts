/**
 * Article body extraction without a DOM: pick the page's content block,
 * strip the site chrome, and make its links and images absolute so the
 * reader can show it offline.
 */

function stripBlocks(html: string, tags: string[]): string {
  let result = html;
  for (const tag of tags) {
    const pattern = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, "gi");
    result = result.replace(pattern, "");
    const selfClosing = new RegExp(`<${tag}\\b[^>]*\\/>`, "gi");
    result = result.replace(selfClosing, "");
  }
  return result;
}

function textLength(html: string): number {
  return html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().length;
}

/** The inner HTML of every `<tag>…</tag>` block, nesting counted. */
function blocksOf(html: string, tag: string): string[] {
  const open = new RegExp(`<${tag}\\b[^>]*>`, "gi");
  const close = new RegExp(`</${tag}\\s*>`, "gi");
  const out: string[] = [];
  let from = 0;
  for (;;) {
    open.lastIndex = from;
    const start = open.exec(html);
    if (!start) break;
    let depth = 1;
    let cursor = start.index + start[0].length;
    let end = html.length;
    for (;;) {
      open.lastIndex = cursor;
      close.lastIndex = cursor;
      const nextOpen = open.exec(html);
      const nextClose = close.exec(html);
      if (!nextClose) break;
      if (nextOpen && nextOpen.index < nextClose.index) {
        depth += 1;
        cursor = nextOpen.index + nextOpen[0].length;
        continue;
      }
      depth -= 1;
      cursor = nextClose.index + nextClose[0].length;
      if (depth === 0) {
        end = nextClose.index;
        break;
      }
    }
    out.push(html.slice(start.index + start[0].length, end));
    from = cursor;
  }
  return out;
}

/** Elements whose class or id reads like an article body, with their tag. */
function contentCandidates(html: string): string[] {
  const found: string[] = [];
  const pattern = /<([a-z][a-z0-9]*)\b([^>]*)>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const tag = match[1]!.toLowerCase();
    const attrs = match[2] ?? "";
    if (!/(class|id)\s*=/i.test(attrs)) continue;
    if (!/(post|article|entry|content|markdown|prose|story|body)/i.test(attrs)) continue;
    if (tag === "body" || tag === "html") continue;
    const block = blocksOf(html.slice(match.index), tag)[0];
    if (block && textLength(block) > 80) found.push(block);
  }
  return found;
}

function linkDensity(html: string): number {
  const total = textLength(html);
  if (total === 0) return 0;
  let linked = 0;
  const pattern = /<a\b[^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) linked += textLength(match[1] ?? "");
  return Math.min(1, linked / total);
}

function paragraphCount(html: string): number {
  return (html.match(/<p\b/gi) ?? []).length;
}

/**
 * How much a block looks like an article body: prose-heavy, low link density,
 * and not the whole page (unclosed tags can make a block run to the end).
 */
function scoreBlock(html: string, documentText: number, semantic: boolean): number {
  const text = textLength(html);
  if (text === 0) return 0;
  if (documentText > 0 && text > documentText * 0.95) return 0;
  const paragraphs = paragraphCount(html);
  if (!semantic && paragraphs < 2) return 0;
  const density = linkDensity(html);
  const prose = text * (1 - density * 0.9);
  return prose * (1 + Math.min(paragraphs, 30) / 10) * (semantic ? 1.2 : 1);
}

function absolutize(html: string, baseUrl: string): string {
  const resolve = (value: string): string => {
    const trimmed = value.trim();
    if (!trimmed || /^(data:|blob:|file:|asset:|#|mailto:|tel:|javascript:)/i.test(trimmed)) {
      return value;
    }
    try {
      return new URL(trimmed, baseUrl).toString();
    } catch {
      return value;
    }
  };

  let result = html.replace(
    /\b(href|src)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (whole, attr: string, _q: string, dq?: string, sq?: string, bare?: string) => {
      const value = dq ?? sq ?? bare ?? "";
      const absolute = resolve(value);
      if (absolute === value) return whole;
      return `${attr}="${absolute}"`;
    },
  );

  // Lazy-loaded images: a data: placeholder in `src` hides the real URL.
  result = result.replace(
    /<img\b[^>]*>/gi,
    (tag) => {
      const lazy = /\bdata-(?:src|original|actualsrc)\s*=\s*("([^"]*)"|'([^']*)')/i.exec(tag);
      if (!lazy) return tag;
      const real = resolve(lazy[2] ?? lazy[3] ?? "");
      if (!real) return tag;
      if (/\bsrc\s*=/i.test(tag)) {
        return tag.replace(/\bsrc\s*=\s*("([^"]*)"|'([^']*)'|[^\s>]+)/i, `src="${real}"`);
      }
      return tag.replace(/<img\b/i, `<img src="${real}"`);
    },
  );
  return result;
}

function decodeEntities(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCodePoint(parseInt(hex, 16)),
    )
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&amp;/g, "&");
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function codeText(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, ""));
}

/**
 * Rouge (and Jekyll's `highlighter-rouge`) writes a code block as a two-column
 * table: line numbers in one cell, the code with token spans in the other.
 * `TextView` shows a table as a table, so the block looks broken. Rewrite it as
 * one `<pre><code class="language-…">` with the plain code, which the text view
 * highlights by its language.
 */
export function normalizeCodeBlocks(html: string): string {
  let result = html;
  const opener = /<div class="language-([a-z0-9-]+)[^"]*highlighter-rouge"[^>]*>/gi;
  for (;;) {
    opener.lastIndex = 0;
    const match = opener.exec(result);
    if (!match) break;
    const language = match[1] ?? "plaintext";
    const inner = blocksOf(result.slice(match.index), "div")[0];
    if (inner === undefined) break;

    const codeCell = inner.indexOf('class="rouge-code"');
    const source = codeCell >= 0 ? inner.slice(codeCell) : inner;
    const pres = blocksOf(source, "pre").filter(
      (block) => !/^\s*1\s*2\s*3/.test(codeText(block)) || codeCell >= 0,
    );
    const code = codeText(pres[0] ?? source).replace(/\n+$/, "");
    if (!code.trim()) {
      result =
        result.slice(0, match.index) +
        result.slice(match.index + match[0].length);
      continue;
    }
    const replacement = `<pre><code class="language-${language}">${escapeHtml(code)}</code></pre>`;
    const blockEnd =
      match.index +
      match[0].length +
      (blocksOf(result.slice(match.index), "div")[0]?.length ?? 0) +
      "</div>".length;
    result = result.slice(0, match.index) + replacement + result.slice(blockEnd);
  }

  // Line-number columns that survived (plain <pre class="lineno"> blocks).
  result = result.replace(/<pre class="lineno">[\s\S]*?<\/pre>/gi, "");
  // Inline code keeps its text, not Jekyll's wrapper classes.
  result = result.replace(
    /<code class="language-[a-z0-9-]+ highlighter-rouge">/gi,
    "<code>",
  );
  return result;
}

/** Drops the page's own headline so the reader does not show it twice. */
function dropHeadline(html: string, title: string): string {
  const wanted = title.replace(/\s+/g, "").trim();
  if (!wanted) return html;
  const pattern = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i;
  const match = pattern.exec(html);
  if (!match) return html;
  const text = (match[1] ?? "").replace(/<[^>]*>/g, "").replace(/\s+/g, "").trim();
  if (!text) return html;
  const similar =
    text === wanted ||
    wanted.includes(text) ||
    text.includes(wanted) ||
    (text.length > 6 && wanted.startsWith(text.slice(0, 6)));
  return similar ? html.replace(match[0], "") : html;
}

/**
 * The readable HTML of a fetched page: its content block, without scripts,
 * navigation, forms or the site's own headline, with absolute URLs.
 */
export function extractArticleHtml(html: string, pageUrl: string, title = ""): string {
  let source = html.replace(/<!--[\s\S]*?-->/g, "");
  source = stripBlocks(source, [
    "script",
    "style",
    "noscript",
    "nav",
    "header",
    "footer",
    "aside",
    "form",
    "iframe",
    "svg",
  ]);

  const documentText = textLength(source);
  const candidates: { html: string; semantic: boolean }[] = [];
  for (const block of blocksOf(source, "article")) {
    candidates.push({ html: block, semantic: true });
  }
  for (const block of blocksOf(source, "main")) {
    candidates.push({ html: block, semantic: true });
  }
  for (const block of contentCandidates(source)) {
    candidates.push({ html: block, semantic: false });
  }

  let body = "";
  let best = 0;
  for (const candidate of candidates) {
    const score = scoreBlock(candidate.html, documentText, candidate.semantic);
    if (score > best) {
      best = score;
      body = candidate.html;
    }
  }
  if (!body) {
    const bodies = blocksOf(source, "body");
    body = bodies[0] ?? source;
  } else {
    // Prefer a prose container inside the chosen block (the page's own
    // article wrapper often adds author and date lines above the text).
    for (const inner of contentCandidates(body)) {
      const score = scoreBlock(inner, documentText, false);
      if (score > 0 && score >= best * 0.7) {
        body = inner;
        best = score;
      }
    }
  }

  body = stripBlocks(body, ["nav", "footer", "aside", "form", "script", "style", "noscript"]);
  body = normalizeCodeBlocks(body);
  body = dropHeadline(body, title);
  return absolutize(body.trim(), pageUrl);
}
