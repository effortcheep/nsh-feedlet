import { expect, test } from "nsh/test";
import {
  addFeed,
  initStore,
  listArticles,
  listFeeds,
  markRead,
  removeFeed,
  saveArticleProgress,
  saveImageBase64,
  searchArticles,
  seedMemoryStore,
  star,
  syncFeed,
  usingNativeStore,
  type Article,
} from "./db";

function article(id: string, feedId: string, date: string, title: string): Article {
  return {
    id,
    feedId,
    guid: id,
    title,
    link: `https://example.com/${id}`,
    publishedAt: date,
    summary: `摘要 ${title}`,
    sourceKind: "html",
    read: false,
    starred: false,
  };
}

test("headless store exposes the same API with seeded data", () => {
  initStore();
  expect(usingNativeStore()).toBe(false);
  seedMemoryStore({
    folders: [{ id: "d1", name: "技术", order: 0 }],
    feeds: [
      { id: "f1", url: "https://a.example/feed", title: "A", folderId: "d1" },
      { id: "f2", url: "https://b.example/feed", title: "B" },
    ],
    articles: [
      article("a1", "f1", "2026-12-01T00:00:00.000Z", "工程治理"),
      article("a2", "f1", "2026-12-02T00:00:00.000Z", "第二个"),
      article("a3", "f2", "2026-12-03T00:00:00.000Z", "第三个"),
    ],
    bodies: { a1: "正文里有海内存知己" },
  });

  expect(listFeeds()).toHaveLength(2);
  expect(listFeeds()[0]!.unreadCount).toBe(2);
  const all = listArticles({ limit: 2 });
  expect(all.items.map((item) => item.id)).toEqual(["a3", "a2"]);
  expect(all.hasMore).toBe(true);
  const next = listArticles({ limit: 2, before: all.nextCursor! });
  expect(next.items.map((item) => item.id)).toEqual(["a1"]);
  expect(listArticles({ folderId: "d1" }).items).toHaveLength(2);
  expect(listArticles({ unread: true }).items).toHaveLength(3);
  markRead("a1", true);
  expect(listArticles({ unread: true }).items).toHaveLength(2);
  star("a3", true);
  expect(listArticles({ starred: true }).items.map((item) => item.id)).toEqual(["a3"]);
  const found = searchArticles("海内存知己");
  expect(found.items.map((item) => item.id)).toEqual(["a1"]);

  const added = addFeed({ url: "https://c.example/feed", title: "C" });
  expect(added.title).toBe("C");
  expect(listFeeds()).toHaveLength(3);
});

test("sync deduplicates and feed removal defaults to keeping articles", () => {
  seedMemoryStore({ feeds: [{ id: "f1", url: "https://a.example/feed", title: "A" }] });
  const entries = [
    {
      guid: "g1",
      title: "标题",
      link: "https://example.com/g1",
      publishedAt: "2026-12-01T00:00:00.000Z",
      summary: "摘要",
      content: "<p>正文</p>",
      sourceKind: "html" as const,
    },
  ];
  expect(syncFeed({ feedId: "f1", articles: entries }).inserted).toBe(1);
  expect(syncFeed({ feedId: "f1", articles: entries }).updated).toBe(1);
  expect(listArticles({}).items).toHaveLength(1);
  markRead("g1", true);
  syncFeed({ feedId: "f1", articles: [{ ...entries[0]!, title: "新标题" }] });
  expect(listArticles({}).items[0]!.title).toBe("新标题");
  expect(listArticles({}).items[0]!.read).toBe(true);

  removeFeed("f1");
  expect(listFeeds()).toHaveLength(0);
  expect(listArticles({}).items).toHaveLength(1);
  expect(saveImageBase64("https://example.com/a.png", "AAA", "image/png").path).toMatch(
    /^memory-images\//,
  );
});


test("reading progress is saved per article", () => {
  seedMemoryStore({
    feeds: [{ id: "f1", url: "https://a.example/feed", title: "A" }],
    articles: [article("a1", "f1", "2026-12-01T00:00:00.000Z", "读到一半")],
  });
  saveArticleProgress("a1", 1234, 0.34);
  const found = listArticles({}).items[0]!;
  expect(found.scrollY).toBe(1234);
  expect(found.progress).toBe(0.34);
});
