/**
 * Feed parsing without a DOM: a small XML tokenizer + tree, then format-specific
 * readers for RSS 2.0, Atom, RDF and JSON Feed. Pure functions, no network.
 *
 * The whole parse is defensive: malformed XML, missing fields, bad dates and
 * undecodable characters drop at most one entry, never the whole refresh.
 */

export type SourceKind = "html" | "markdown";

export interface ParsedEntry {
  /** Stable upstream id when present; the store hashes title/date as a fallback. */
  guid: string;
  title: string;
  link: string;
  /** ISO-8601 UTC, or "" when the date cannot be parsed. */
  publishedAt: string;
  summary: string;
  content?: string;
  /** Atom `<content src="..."/>`: body must be fetched separately. */
  contentSrc?: string;
  sourceKind: SourceKind;
}

export interface ParsedFeed {
  title: string;
  siteUrl: string;
  entries: ParsedEntry[];
}

interface Node {
  name: string;
  attrs: Record<string, string>;
  children: (Node | string)[];
}

type Token =
  | { kind: "start"; name: string; attrs: Record<string, string>; selfClosing: boolean }
  | { kind: "end"; name: string }
  | { kind: "text"; value: string };

const EMPTY: ParsedFeed = { title: "", siteUrl: "", entries: [] };

function isNode(value: Node | string): value is Node {
  return typeof value !== "string";
}

function localName(name: string): string {
  const colon = name.indexOf(":");
  return colon < 0 ? name : name.slice(colon + 1);
}

function decodeEntities(text: string): string {
  if (!text.includes("&")) return text;
  return text.replace(
    /&(#x[0-9a-fA-F]+|#\d+|[A-Za-z][A-Za-z0-9]*);/g,
    (whole, code: string) => {
      switch (code) {
        case "lt": return "<";
        case "gt": return ">";
        case "amp": return "&";
        case "quot": return '"';
        case "apos": return "'";
        case "nbsp": return "\u00a0";
      }
      if (code.startsWith("#")) {
        const hex = code[1]?.toLowerCase() === "x";
        const digits = hex ? code.slice(2) : code.slice(1);
        const point = hex ? parseInt(digits, 16) : parseInt(digits, 10);
        if (Number.isFinite(point) && point >= 0 && point <= 0x10ffff) {
          try {
            return String.fromCodePoint(point);
          } catch {
            return whole;
          }
        }
      }
      return whole;
    },
  );
}

function parseAttrs(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const pattern = /([A-Za-z_:][\w.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    const value = decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
    attrs[match[1]!] = value;
    attrs[localName(match[1]!)] = value;
  }
  return attrs;
}

function tokenize(xml: string): Token[] {
  const tokens: Token[] = [];
  let pending = "";
  let index = 0;
  const flush = () => {
    if (pending) {
      tokens.push({ kind: "text", value: decodeEntities(pending) });
      pending = "";
    }
  };

  while (index < xml.length) {
    const open = xml.indexOf("<", index);
    if (open < 0) {
      pending += xml.slice(index);
      break;
    }
    pending += xml.slice(index, open);
    index = open;

    if (xml.startsWith("<!--", index)) {
      const end = xml.indexOf("-->", index + 4);
      index = end < 0 ? xml.length : end + 3;
      continue;
    }
    if (xml.startsWith("<![CDATA[", index)) {
      const end = xml.indexOf("]]>", index + 9);
      const value = xml.slice(index + 9, end < 0 ? xml.length : end);
      flush();
      tokens.push({ kind: "text", value });
      index = end < 0 ? xml.length : end + 3;
      continue;
    }
    if (xml.startsWith("<?", index)) {
      const end = xml.indexOf("?>", index + 2);
      index = end < 0 ? xml.length : end + 2;
      continue;
    }
    if (xml.startsWith("<!", index)) {
      const end = xml.indexOf(">", index + 2);
      index = end < 0 ? xml.length : end + 1;
      continue;
    }

    const close = xml.indexOf(">", index);
    if (close < 0) {
      pending += xml.slice(index);
      break;
    }
    const inner = xml.slice(index + 1, close);
    index = close + 1;

    if (inner.startsWith("/")) {
      const name = inner.slice(1).trim().split(/\s/, 1)[0];
      if (name) {
        flush();
        tokens.push({ kind: "end", name: localName(name) });
      }
      continue;
    }

    const selfClosing = inner.endsWith("/");
    const body = selfClosing ? inner.slice(0, -1) : inner;
    const match = /^([A-Za-z_][\w.:-]*)/.exec(body);
    if (!match) {
      pending += `<${inner}>`;
      continue;
    }
    flush();
    tokens.push({
      kind: "start",
      name: localName(match[1]!),
      attrs: parseAttrs(body.slice(match[1]!.length)),
      selfClosing,
    });
  }
  flush();
  return tokens;
}

function buildTree(tokens: Token[]): Node[] {
  const roots: Node[] = [];
  const stack: Node[] = [];
  for (const token of tokens) {
    if (token.kind === "text") {
      const top = stack[stack.length - 1];
      if (top) top.children.push(token.value);
      else if (token.value.trim()) roots.push({ name: "#text", attrs: {}, children: [token.value] });
      continue;
    }
    if (token.kind === "start") {
      const node: Node = { name: token.name, attrs: token.attrs, children: [] };
      const top = stack[stack.length - 1];
      if (top) top.children.push(node);
      else roots.push(node);
      if (!token.selfClosing) stack.push(node);
      continue;
    }
    for (let i = stack.length - 1; i >= 0; i--) {
      if (stack[i]!.name === token.name) {
        stack.length = i;
        break;
      }
    }
  }
  return roots;
}

function elements(node: Node): Node[] {
  return node.children.filter(isNode);
}

function findAll(nodes: Node[], name: string): Node[] {
  const found: Node[] = [];
  const visit = (list: Node[]) => {
    for (const node of list) {
      if (node.name === name) found.push(node);
      visit(elements(node));
    }
  };
  visit(nodes);
  return found;
}

function child(node: Node, name: string): Node | undefined {
  return elements(node).find((item) => item.name === name);
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function textOf(node: Node): string {
  let text = "";
  for (const part of node.children) {
    text += typeof part === "string" ? part : textOf(part);
  }
  return text.replace(/\uFFFD/g, "").trim();
}

function innerHtml(node: Node): string {
  let html = "";
  for (const part of node.children) {
    if (typeof part === "string") {
      html += escapeHtml(part);
      continue;
    }
    const attrs = Object.entries(part.attrs)
      .filter(([key]) => !key.includes(":"))
      .map(([key, value]) => ` ${key}="${escapeHtml(value)}"`)
      .join("");
    html += `<${part.name}${attrs}>${innerHtml(part)}</${part.name}>`;
  }
  return html.trim();
}

function contentOf(node: Node): string {
  const type = (node.attrs["type"] ?? "").toLowerCase();
  if (type.includes("xhtml")) {
    const first = elements(node)[0];
    return first ? innerHtml(first) : textOf(node);
  }
  if (elements(node).length > 0) return innerHtml(node);
  return textOf(node);
}

function looksLikeHtml(text: string): boolean {
  return /<\/?[A-Za-z][^>]*>/u.test(text);
}

function absolute(value: string, base: string): string {
  if (!value) return "";
  if (!base) return value;
  try {
    return new URL(value, base).toString();
  } catch {
    return value;
  }
}

function absolutizeHtml(html: string, base: string): string {
  if (!html || !base) return html;
  return html.replace(
    /\b(href|src)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (whole, _attr: string, quoted: string, double?: string, single?: string, bare?: string) => {
      const value = double ?? single ?? bare ?? "";
      const quote = quoted[0];
      const resolved = absolute(value, base);
      return `${whole.slice(0, whole.indexOf(quoted!))}${quote}${resolved}${quote}`;
    },
  );
}

function normalizeDate(value: string): string {
  if (!value) return "";
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : "";
}

function text(parent: Node, name: string): string {
  return child(parent, name) ? textOf(child(parent, name)!) : "";
}

function makeEntry(
  values: Omit<ParsedEntry, "sourceKind"> & { sourceKind?: SourceKind },
  base: string,
): ParsedEntry {
  const sourceKind: SourceKind = values.sourceKind ?? "markdown";
  return {
    guid: values.guid,
    title: values.title,
    link: absolute(values.link, base),
    publishedAt: values.publishedAt,
    summary: values.summary,
    ...(values.content ? { content: absolutizeHtml(values.content, values.link || base) } : {}),
    ...(values.contentSrc ? { contentSrc: absolute(values.contentSrc, base) } : {}),
    sourceKind,
  };
}

function parseAtom(root: Node, feedUrl: string): ParsedFeed {
  const links = elements(root).filter((node) => node.name === "link");
  const alternate =
    links.find((link) => (link.attrs["rel"] ?? "alternate") === "alternate" && link.attrs["href"]) ??
    links.find((link) => link.attrs["href"]);
  const siteUrl = absolute(alternate?.attrs["href"] ?? text(root, "id"), feedUrl);
  const entries: ParsedEntry[] = [];
  for (const item of findAll([root], "entry")) {
    try {
      const itemLinks = elements(item).filter((node) => node.name === "link");
      const linkNode =
        itemLinks.find((link) => (link.attrs["rel"] ?? "alternate") === "alternate" && link.attrs["href"]) ??
        itemLinks.find((link) => link.attrs["href"]);
      const link = absolute(linkNode?.attrs["href"] ?? text(item, "link") ?? text(item, "id"), feedUrl);
      const summaryNode = child(item, "summary");
      const contentNode = child(item, "content");
      const summary = summaryNode ? contentOf(summaryNode) : contentOf(child(item, "subtitle") ?? { name: "", attrs: {}, children: [] });
      const contentSrc = contentNode?.attrs["src"] ?? "";
      const content = contentSrc ? "" : contentNode ? contentOf(contentNode) : "";
      entries.push(
        makeEntry(
          {
            guid: text(item, "id"),
            title: text(item, "title"),
            link,
            publishedAt: normalizeDate(text(item, "published") || text(item, "updated")),
            summary: absolutizeHtml(summary, link || feedUrl),
            content,
            contentSrc,
            sourceKind: looksLikeHtml(content) ? "html" : "markdown",
          },
          feedUrl,
        ),
      );
    } catch {
      // Skip the broken entry only.
    }
  }
  return { title: text(root, "title"), siteUrl, entries };
}

function parseRss(root: Node, feedUrl: string): ParsedFeed {
  const channel = child(root, "channel") ?? root;
  const siteUrl = absolute(text(channel, "link"), feedUrl);
  // RDF keeps <item> next to <channel>, RSS 2.0 keeps it inside: search both.
  const entries: ParsedEntry[] = [];
  for (const item of findAll([root], "item")) {
    try {
      const link = absolute(text(item, "link"), feedUrl);
      const summary = text(item, "description") || text(item, "summary");
      const content = text(item, "encoded") || text(item, "content");
      entries.push(
        makeEntry(
          {
            guid: text(item, "guid") || text(item, "id"),
            title: text(item, "title"),
            link,
            publishedAt: normalizeDate(text(item, "pubDate") || text(item, "date")),
            summary: absolutizeHtml(summary, link || feedUrl),
            content,
            sourceKind: looksLikeHtml(content) ? "html" : "markdown",
          },
          feedUrl,
        ),
      );
    } catch {
      // Skip the broken item only.
    }
  }
  return { title: text(channel, "title"), siteUrl, entries };
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function parseJsonFeed(source: string, feedUrl: string): ParsedFeed {
  const data: unknown = JSON.parse(source);
  if (!data || typeof data !== "object") return EMPTY;
  const feed = data as Record<string, unknown>;
  const entries: ParsedEntry[] = [];
  const items = Array.isArray(feed["items"]) ? feed["items"] : [];
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    try {
      const value = item as Record<string, unknown>;
      const html = asString(value["content_html"]);
      const content = html || asString(value["content_text"]);
      entries.push(
        makeEntry(
          {
            guid: asString(value["id"]),
            title: asString(value["title"]),
            link: absolute(asString(value["url"] || value["external_url"]), feedUrl),
            publishedAt: normalizeDate(asString(value["date_published"] || value["date_modified"])),
            summary: absolutizeHtml(asString(value["summary"]), feedUrl),
            content,
            sourceKind: html ? "html" : "markdown",
          },
          feedUrl,
        ),
      );
    } catch {
      // Skip the broken item only.
    }
  }
  return {
    title: asString(feed["title"]),
    siteUrl: absolute(asString(feed["home_page_url"] || feed["url"]), feedUrl),
    entries,
  };
}

/** Parses a feed document. Never throws; an unusable document yields no entries. */
export function parseFeed(source: string, feedUrl = ""): ParsedFeed {
  const text = source.replace(/^\uFEFF/, "").trim();
  if (!text) return EMPTY;
  if (text[0] === "{" || text[0] === "[") {
    try {
      return parseJsonFeed(text, feedUrl);
    } catch {
      return EMPTY;
    }
  }
  try {
    const roots = buildTree(tokenize(text));
    const root = roots.find(isNode);
    if (!root) return EMPTY;
    if (root.name === "feed") return parseAtom(root, feedUrl);
    return parseRss(root, feedUrl);
  } catch {
    return EMPTY;
  }
}
