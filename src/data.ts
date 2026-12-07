/**
 * Derived views over the store: the scoped list, counts and the header text.
 * Every read touches `dataVersion` so a mutation re-renders what shows it.
 */

import {
  listArticles,
  listFeeds,
  listFolders,
  searchArticles,
  type Article,
  type Feed,
  type Folder,
} from "./store/db";
import {
  activeNav,
  dataVersion,
  quickFilter,
  searchQuery,
  selectedArticleId,
  type ListQuickFilter,
  type SmartView,
} from "./state";

export function feeds(): Feed[] {
  dataVersion();
  return listFeeds();
}

export function folders(): Folder[] {
  dataVersion();
  return listFolders();
}

function allArticles(): Article[] {
  dataVersion();
  return listArticles({ limit: 500 }).items;
}

export function unreadTotal(): number {
  return allArticles().filter((article) => !article.read).length;
}

export function starredTotal(): number {
  return allArticles().filter((article) => article.starred).length;
}

export function offlineTotal(): number {
  return allArticles().filter((article) => article.hasBody).length;
}

export function totalArticles(): number {
  return allArticles().length;
}

/** Unread counts by feed id, for the sidebar's numbers. */
export function feedUnread(): Map<string, number> {
  const counts = new Map<string, number>();
  for (const article of allArticles()) {
    if (article.read) continue;
    counts.set(article.feedId, (counts.get(article.feedId) ?? 0) + 1);
  }
  return counts;
}

export function feedsByCategory(): {
  byCategory: Map<string, Feed[]>;
  uncategorized: Feed[];
} {
  const list = feeds();
  const known = new Set(folders().map((folder) => folder.id));
  const byCategory = new Map<string, Feed[]>();
  const uncategorized: Feed[] = [];
  for (const feed of list) {
    if (feed.folderId && known.has(feed.folderId)) {
      const bucket = byCategory.get(feed.folderId) ?? [];
      bucket.push(feed);
      byCategory.set(feed.folderId, bucket);
    } else {
      uncategorized.push(feed);
    }
  }
  return { byCategory, uncategorized };
}

function scoped(): Article[] {
  dataVersion();
  const nav = activeNav();
  if (nav.type === "smart") {
    const view: SmartView = nav.view;
    return listArticles({ limit: 500 }).items.filter((article) => {
      if (view === "unread") return !article.read;
      if (view === "starred") return article.starred;
      if (view === "offline") return article.hasBody;
      return true;
    });
  }
  if (nav.type === "feed") {
    return listArticles({ feedId: nav.id, limit: 500 }).items;
  }
  if (nav.type === "category") {
    return listArticles({ folderId: nav.id, limit: 500 }).items;
  }
  const uncategorizedIds = new Set(feedsByCategory().uncategorized.map((feed) => feed.id));
  return allArticles().filter((article) => uncategorizedIds.has(article.feedId));
}

/** What the list shows: the scoped articles under the quick filter and search. */
export function visibleArticles(): Article[] {
  const query = searchQuery().trim();
  const filter: ListQuickFilter = quickFilter();

  if (query) {
    const ids = new Set(scoped().map((article) => article.id));
    // FTS5 matches title, summary and body; keep only what the nav scopes.
    return searchArticles(query, 200).items.filter((article) => ids.has(article.id));
  }

  const items = scoped();
  if (filter === "unread") return items.filter((article) => !article.read);
  if (filter === "offline") return items.filter((article) => article.hasBody);
  return items;
}

export function selectedArticle(): Article | null {
  dataVersion();
  const id = selectedArticleId();
  if (!id) return null;
  const found = visibleArticles().find((article) => article.id === id);
  if (found) return found;
  // Keep showing the article when a filter hides it.
  return listArticles({ limit: 500 }).items.find((article) => article.id === id) ?? null;
}

export interface ViewHeader {
  title: string;
  subtitle: string;
}

export function viewHeader(count: number): ViewHeader {
  const nav = activeNav();
  if (nav.type === "smart") {
    const titles: Record<SmartView, string> = {
      all: "全部文章",
      unread: "未读文章",
      starred: "星标收藏",
      offline: "离线阅读库",
    };
    return {
      title: titles[nav.view],
      subtitle:
        nav.view === "offline"
          ? "已保存在本地，无网络也可阅读"
          : `${count} 篇文章`,
    };
  }
  if (nav.type === "category") {
    const folder = folders().find((item) => item.id === nav.id);
    const feedCount = (feedsByCategory().byCategory.get(nav.id) ?? []).length;
    return {
      title: folder?.name ?? "分类",
      subtitle: `${feedCount} 个订阅源 · ${count} 篇文章`,
    };
  }
  if (nav.type === "uncategorized") {
    return {
      title: "未分类",
      subtitle: `${feedsByCategory().uncategorized.length} 个订阅源`,
    };
  }
  const feed = feeds().find((item) => item.id === nav.id);
  return { title: feed?.title ?? "订阅源", subtitle: feed?.url ?? "" };
}

/** Minutes of reading, at the prototype's 300 words a minute. */
export function readingMinutes(text: string): number {
  const stripped = text.replace(/[#>*_`~\-\[\]()!]/g, " ");
  const cjk = (stripped.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const words = stripped.trim().split(/\s+/).filter(Boolean).length;
  const minutes = Math.round(cjk / 400 + words / 220);
  return Math.max(1, minutes);
}
