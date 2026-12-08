/**
 * TSX-side facade over the Rust SQLite module. `Store.request` is synchronous,
 * so this whole API is synchronous too; callers may still `await` the values.
 *
 * On headless / non-mobile hosts there is no dataDir and no SQLite module, so
 * the same API runs against a small in-memory store. Tests seed it with
 * `seedMemoryStore({ feeds, folders, articles, bodies })`.
 */

import { platform } from "nsh";
import process from "process";
import { Store } from "feedlet-store";

export interface Feed {
  id: string;
  url: string;
  title: string;
  siteUrl?: string | null;
  folderId?: string | null;
  lastFetchedAt?: string | null;
  etag?: string | null;
  lastModified?: string | null;
  error?: string | null;
  articleCount?: number;
  unreadCount?: number;
}

export interface Folder {
  id: string;
  name: string;
  order: number;
}

export type SourceKind = "html" | "markdown";

export interface Article {
  id: string;
  feedId: string;
  guid?: string | null;
  title: string;
  link?: string | null;
  publishedAt?: string | null;
  summary: string;
  sourceKind: SourceKind;
  contentSrc?: string | null;
  read: boolean;
  starred: boolean;
  /** True when a body is cached locally (the prototype's "offline saved"). */
  hasBody?: boolean;
  /** Absolute scroll offset and 0..1 progress of the last reading position. */
  scrollY?: number;
  progress?: number;
}

export interface ArticleBody {
  body: string;
  sourceKind: SourceKind;
  contentSrc?: string | null;
}

export interface ArticlePage {
  items: Article[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface SearchPage {
  items: Article[];
  nextOffset: number | null;
  hasMore: boolean;
}

export interface ArticleInput {
  guid?: string;
  title: string;
  link?: string;
  publishedAt?: string;
  summary?: string;
  content?: string;
  contentSrc?: string;
  sourceKind?: SourceKind;
}

export interface ArticleFilter {
  feedId?: string;
  folderId?: string;
  /** true: only unread; false: only read. */
  unread?: boolean;
  /** Raw read flag, if a caller prefers it over `unread`. */
  read?: boolean;
  starred?: boolean;
  /** Optional LIKE filter on title / summary. */
  query?: string;
  limit?: number;
  before?: string;
}

export interface SyncInput {
  feedId: string;
  articles: ArticleInput[];
  title?: string;
  siteUrl?: string;
  etag?: string;
  lastModified?: string;
  lastFetchedAt?: string;
  /** null clears a previous error. */
  error?: string | null;
}

export interface SavedImage {
  path: string;
  uri: string;
  bytes: number;
}

interface MemorySeed {
  feeds?: Feed[];
  folders?: Folder[];
  articles?: Article[];
  bodies?: Record<string, string | ArticleBody>;
}

interface MemoryState {
  feeds: Feed[];
  folders: Folder[];
  articles: Article[];
  bodies: Map<string, ArticleBody>;
  images: Map<string, SavedImage>;
}

const memory: MemoryState = {
  feeds: [],
  folders: [],
  articles: [],
  bodies: new Map(),
  images: new Map(),
};

let initialized = false;
let native = false;
let activeDir = "";

function hash32(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function bool(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function num(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function callNative<T>(route: string, body: object): T {
  const raw = Store.request(route, JSON.stringify(body));
  const envelope = JSON.parse(raw) as {
    ok: boolean;
    data?: T;
    error?: { code: string; message: string };
  };
  if (!envelope.ok) {
    const error = envelope.error ?? { code: "store", message: raw };
    throw new Error(`${error.code}: ${error.message}`);
  }
  return envelope.data as T;
}

function ensureInit(): void {
  if (!initialized) initStore();
}

function request<T>(route: string, body: object): T {
  ensureInit();
  return native
    ? callNative<T>(route, body)
    : memoryRequest<T>(route, body as Record<string, unknown>);
}

/** Call once at startup with `process.dataDir`. A no-op on headless hosts. */
export function initStore(dir?: string, forceNative = false): void {
  const candidate = dir ?? process.dataDir ?? "";
  const mobile = platform.os === "ios" || platform.os === "android";
  if (candidate && (mobile || forceNative)) {
    const result = callNative<{ dir: string; version: number }>("init", { dir: candidate });
    activeDir = result.dir;
    native = true;
  } else {
    native = false;
    activeDir = "";
  }
  initialized = true;
}

/** Replace the headless store's contents. Safe to call before initStore(). */
export function seedMemoryStore(seed: MemorySeed = {}): void {
  initialized = true;
  native = false;
  memory.feeds = (seed.feeds ?? []).map((feed) => ({ ...feed }));
  memory.folders = (seed.folders ?? []).map((folder) => ({ ...folder }));
  memory.articles = (seed.articles ?? []).map((article) => ({ ...article }));
  memory.bodies = new Map();
  if (seed.bodies) {
    for (const [id, value] of Object.entries(seed.bodies)) {
      memory.bodies.set(
        id,
        typeof value === "string"
          ? { body: value, sourceKind: "html", contentSrc: null }
          : { ...value },
      );
    }
  }
  memory.images = new Map();
}

export function resetMemoryStore(): void {
  seedMemoryStore();
}

/** Whether calls currently reach SQLite (vs the headless in-memory store). */
export function usingNativeStore(): boolean {
  ensureInit();
  return native;
}

export function activeDataDir(): string {
  ensureInit();
  return activeDir;
}

// ---------------------------------------------------------------------------
// Headless implementation of the same routes
// ---------------------------------------------------------------------------

function sortedArticles(items: Article[]): Article[] {
  return items.sort((left, right) => {
    const a = left.publishedAt ?? "";
    const b = right.publishedAt ?? "";
    if (a !== b) return a < b ? 1 : -1;
    return left.id < right.id ? 1 : left.id > right.id ? -1 : 0;
  });
}

function matches(article: Article, filter: Record<string, unknown>): boolean {
  const feedId = str(filter["feedId"]);
  if (feedId && article.feedId !== feedId) return false;
  const folderId = str(filter["folderId"]);
  if (folderId) {
    const ids = new Set(
      memory.feeds.filter((feed) => feed.folderId === folderId).map((feed) => feed.id),
    );
    if (!ids.has(article.feedId)) return false;
  }
  const unread = bool(filter["unread"]);
  if (unread !== undefined && article.read === unread) return false;
  const read = bool(filter["read"]);
  if (read !== undefined && article.read !== read) return false;
  const starred = bool(filter["starred"]);
  if (starred !== undefined && article.starred !== starred) return false;
  const query = str(filter["query"]).toLowerCase();
  if (query) {
    const body = memory.bodies.get(article.id)?.body ?? "";
    if (
      !article.title.toLowerCase().includes(query) &&
      !article.summary.toLowerCase().includes(query) &&
      !body.toLowerCase().includes(query)
    ) {
      return false;
    }
  }
  return true;
}

function memoryRequest<T>(route: string, body: Record<string, unknown>): T {
  switch (route) {
    case "init":
      return { dir: activeDir || "memory", version: 1 } as T;

    case "feeds.list": {
      const feeds = memory.feeds.slice().sort((a, b) => a.title.localeCompare(b.title));
      return feeds.map((feed) => withCounts(feed)) as T;
    }
    case "feeds.get": {
      const feed = memory.feeds.find((item) => item.id === str(body["id"]));
      return (feed ? withCounts(feed) : null) as T;
    }
    case "feeds.add": {
      const url = str(body["url"]);
      if (!url) throw new Error("bad_request: missing url");
      let feed = memory.feeds.find((item) => item.url === url);
      if (!feed) {
        feed = {
          id: `f_${hash32(url)}`,
          url,
          title: str(body["title"]) || url,
          siteUrl: str(body["siteUrl"]) || null,
          folderId: str(body["folderId"]) || null,
        };
        memory.feeds.push(feed);
      }
      return withCounts(feed) as T;
    }
    case "feeds.update": {
      const feed = memory.feeds.find((item) => item.id === str(body["id"]));
      if (!feed) throw new Error(`bad_request: unknown feed ${str(body["id"])}`);
      for (const key of [
        "url", "title", "siteUrl", "folderId", "etag", "lastModified", "lastFetchedAt", "error",
      ] as const) {
        if (body[key] !== undefined) {
          (feed as unknown as Record<string, unknown>)[key] = body[key];
        }
      }
      return withCounts(feed) as T;
    }
    case "feeds.remove": {
      const id = str(body["id"]);
      if (body["deleteArticles"] === true) {
        memory.articles = memory.articles.filter((article) => article.feedId !== id);
      }
      memory.feeds = memory.feeds.filter((feed) => feed.id !== id);
      return { removed: true } as T;
    }

    case "folders.list":
      return memory.folders.slice().sort((a, b) => a.order - b.order) as T;
    case "folders.add": {
      const folder: Folder = {
        id: `d_${hash32(`${str(body["name"])}${Date.now()}${Math.random()}`)}`,
        name: str(body["name"]),
        order: num(body["order"], 0),
      };
      memory.folders.push(folder);
      return folder as T;
    }
    case "folders.update": {
      const folder = memory.folders.find((item) => item.id === str(body["id"]));
      if (!folder) throw new Error("bad_request: unknown folder");
      if (body["name"] !== undefined) folder.name = str(body["name"]);
      if (body["order"] !== undefined) folder.order = num(body["order"], folder.order);
      return folder as T;
    }
    case "folders.remove": {
      const id = str(body["id"]);
      for (const feed of memory.feeds) if (feed.folderId === id) feed.folderId = null;
      memory.folders = memory.folders.filter((folder) => folder.id !== id);
      return { removed: true } as T;
    }
    case "folders.reorder": {
      strings(body["ids"]).forEach((id, index) => {
        const folder = memory.folders.find((item) => item.id === id);
        if (folder) folder.order = index;
      });
      return { updated: strings(body["ids"]).length } as T;
    }

    case "articles.list": {
      const limit = Math.max(1, Math.min(200, num(body["limit"], 30)));
      let items = sortedArticles(memory.articles.filter((article) => matches(article, body)));
      const cursor = str(body["before"]);
      if (cursor) {
        const [date = "", id = ""] = cursor.split("\u001f");
        items = items.filter(
          (article) =>
            (article.publishedAt ?? "") < date ||
            ((article.publishedAt ?? "") === date && article.id < id),
        );
      }
      const hasMore = items.length > limit;
      const page = items.slice(0, limit);
      return {
        items: page.map((article) => withBody(article)),
        nextCursor: hasMore && page.length ? cursorFor(page[page.length - 1]!) : null,
        hasMore,
      } as T;
    }
    case "articles.get": {
      const article = memory.articles.find((item) => item.id === str(body["id"]));
      return (article ? withBody(article) : null) as T;
    }
    case "articles.body": {
      const id = str(body["id"]);
      const article = memory.articles.find((item) => item.id === id);
      if (!article) return null as T;
      const stored = memory.bodies.get(id);
      return {
        body: stored?.body ?? "",
        sourceKind: stored?.sourceKind ?? article.sourceKind,
        contentSrc: stored?.contentSrc ?? article.contentSrc ?? null,
      } as T;
    }
    case "articles.markRead": {
      const ids = [...(body["id"] ? [str(body["id"])] : []), ...strings(body["ids"])];
      const read = body["read"] === undefined ? true : Boolean(body["read"]);
      let updated = 0;
      for (const article of memory.articles) {
        if (ids.includes(article.id)) {
          article.read = read;
          updated++;
        }
      }
      return { updated } as T;
    }
    case "articles.star": {
      const ids = [...(body["id"] ? [str(body["id"])] : []), ...strings(body["ids"])];
      const starred = body["starred"] === undefined ? true : Boolean(body["starred"]);
      let updated = 0;
      for (const article of memory.articles) {
        if (ids.includes(article.id)) {
          article.starred = starred;
          updated++;
        }
      }
      return { updated } as T;
    }
    case "articles.progress": {
      const article = memory.articles.find((item) => item.id === str(body["id"]));
      if (!article) return { saved: false } as T;
      article.scrollY = num(body["scrollY"], 0);
      article.progress = num(body["progress"], 0);
      return { saved: true } as T;
    }

    case "articles.remove": {
      const id = str(body["id"]);
      const before = memory.articles.length;
      memory.articles = memory.articles.filter((article) => article.id !== id);
      memory.bodies.delete(id);
      return { removed: memory.articles.length < before } as T;
    }
    case "search": {
      const query = str(body["query"]);
      const limit = Math.max(1, Math.min(200, num(body["limit"], 30)));
      const offset = Math.max(0, num(body["offset"], 0));
      const items = sortedArticles(
        memory.articles.filter((article) => matches(article, { query })),
      ).slice(offset, offset + limit + 1);
      const hasMore = items.length > limit;
      const page = items.slice(0, limit);
      return {
        items: page.map((article) => withBody(article)),
        nextOffset: hasMore ? offset + limit : null,
        hasMore,
      } as T;
    }
    case "sync.feed": {
      const feedId = str(body["feedId"]);
      const feed = memory.feeds.find((item) => item.id === feedId);
      if (feed) {
        for (const key of ["title", "siteUrl", "etag", "lastModified", "lastFetchedAt", "error"] as const) {
          if (body[key] !== undefined) {
            (feed as unknown as Record<string, unknown>)[key] = body[key];
          }
        }
      }
      const entries = Array.isArray(body["articles"]) ? body["articles"] : [];
      let inserted = 0;
      let updated = 0;
      for (const value of entries) {
        if (!value || typeof value !== "object") continue;
        const item = value as Record<string, unknown>;
        const guid = str(item["guid"]);
        const link = str(item["link"]);
        const title = str(item["title"]);
        const publishedAt = str(item["publishedAt"]);
        const id = guid || link || `a_${hash32(`${feedId}\u001f${title}\u001f${publishedAt}`)}`;
        const sourceKind: SourceKind = item["sourceKind"] === "html" ? "html" : "markdown";
        const existing = memory.articles.find((article) => article.id === id);
        const next: Article = {
          id,
          feedId,
          guid: guid || existing?.guid || null,
          title,
          link: link || existing?.link || null,
          publishedAt: publishedAt || existing?.publishedAt || null,
          summary: str(item["summary"]),
          sourceKind,
          contentSrc: str(item["contentSrc"]) || existing?.contentSrc || null,
          read: existing?.read ?? false,
          starred: existing?.starred ?? false,
          scrollY: existing?.scrollY ?? 0,
          progress: existing?.progress ?? 0,
        };
        if (existing) {
          Object.assign(existing, next);
          updated++;
        } else {
          memory.articles.push(next);
          inserted++;
        }
        if (str(item["content"])) {
          memory.bodies.set(id, {
            body: str(item["content"]),
            sourceKind,
            contentSrc: str(item["contentSrc"]) || null,
          });
        }
      }
      return { inserted, updated, total: entries.length } as T;
    }
    case "articles.saveBody": {
      const id = str(body["id"]);
      const article = memory.articles.find((item) => item.id === id);
      if (!article) throw new Error(`bad_request: unknown article ${id}`);
      const kind: SourceKind = body["sourceKind"] === "markdown" ? "markdown" : "html";
      article.sourceKind = kind;
      if (body["contentSrc"] !== undefined) {
        article.contentSrc = str(body["contentSrc"]) || null;
      }
      memory.bodies.set(id, {
        body: str(body["body"]),
        sourceKind: kind,
        contentSrc: article.contentSrc ?? null,
      });
      return { saved: true } as T;
    }
    case "articles.dropBody": {
      const id = str(body["id"]);
      const removed = memory.bodies.delete(id);
      return { removed } as T;
    }

    case "images.save": {
      const url = str(body["url"]);
      const encoded = str(body["base64"]);
      const ext = str(body["mime"]).split("/")[1]?.replace("jpeg", "jpg") ?? "img";
      const path = `memory-images/${hash32(url)}.${ext}`;
      const saved: SavedImage = {
        path,
        uri: `file://${path}`,
        bytes: Math.floor(encoded.length * 0.75),
      };
      memory.images.set(url, saved);
      return saved as T;
    }
    default:
      throw new Error(`bad_request: unknown route ${route}`);
  }
}

function withBody(article: Article): Article {
  return { ...article, hasBody: memory.bodies.has(article.id) };
}

function withCounts(feed: Feed): Feed {
  const articles = memory.articles.filter((article) => article.feedId === feed.id);
  return {
    ...feed,
    articleCount: articles.length,
    unreadCount: articles.filter((article) => !article.read).length,
  };
}

function cursorFor(article: Article | undefined): string | null {
  if (!article) return null;
  return `${article.publishedAt ?? ""}\u001f${article.id}`;
}

// ---------------------------------------------------------------------------
// Public API used by the UI
// ---------------------------------------------------------------------------

export function listFeeds(): Feed[] {
  return request<Feed[]>("feeds.list", {});
}

export function getFeed(id: string): Feed | null {
  return request<Feed | null>("feeds.get", { id });
}

export function addFeed(input: { url: string; title?: string; siteUrl?: string; folderId?: string }): Feed {
  return request<Feed>("feeds.add", input);
}

export function updateFeed(id: string, patch: Partial<Feed>): Feed {
  return request<Feed>("feeds.update", { id, ...patch });
}

/** Default keeps articles; pass true only for an explicit "delete articles too". */
export function removeFeed(id: string, deleteArticles = false): void {
  request("feeds.remove", { id, deleteArticles });
}

export function listFolders(): Folder[] {
  return request<Folder[]>("folders.list", {});
}

export function addFolder(name: string, order = 0): Folder {
  return request<Folder>("folders.add", { name, order });
}

export function updateFolder(id: string, patch: { name?: string; order?: number }): Folder {
  return request<Folder>("folders.update", { id, ...patch });
}

export function removeFolder(id: string): void {
  request("folders.remove", { id });
}

export function reorderFolders(ids: string[]): void {
  request("folders.reorder", { ids });
}

export function listArticles(filter: ArticleFilter = {}): ArticlePage {
  return request<ArticlePage>("articles.list", filter);
}

export function getArticle(id: string): Article | null {
  return request<Article | null>("articles.get", { id });
}

export function getArticleBody(id: string): ArticleBody | null {
  return request<ArticleBody | null>("articles.body", { id });
}

export function markRead(ids: string | string[], read = true): void {
  request("articles.markRead", typeof ids === "string" ? { id: ids, read } : { ids, read });
}

export function star(ids: string | string[], starred = true): void {
  request("articles.star", typeof ids === "string" ? { id: ids, starred } : { ids, starred });
}

export const markArticleRead = markRead;
export const markArticleStarred = star;

/** Stores a fetched body for an article (the reader's full-text fetch). */
export function saveArticleBody(
  id: string,
  body: string,
  sourceKind: SourceKind = "html",
  contentSrc?: string | null,
): void {
  request("articles.saveBody", { id, body, sourceKind, contentSrc: contentSrc ?? null });
}

/** Removes the cached body; the article and its summary stay. */
export function dropArticleBody(id: string): void {
  request("articles.dropBody", { id });
}

/** Persist where the reader was: an absolute offset and a 0..1 ratio. */
export function saveArticleProgress(id: string, scrollY: number, progress: number): void {
  request("articles.progress", { id, scrollY, progress });
}

export function removeArticle(id: string): void {
  request("articles.remove", { id });
}

export function searchArticles(query: string, limit = 30, offset = 0): SearchPage {
  return request<SearchPage>("search", { query, limit, offset });
}

/** One transaction per feed. `syncFeed` never touches read / starred flags. */
export function syncFeed(input: SyncInput): { inserted: number; updated: number; total: number } {
  return request("sync.feed", input);
}

export function saveImageBase64(url: string, base64: string, mime?: string): SavedImage {
  return request<SavedImage>("images.save", { url, base64, mime });
}
