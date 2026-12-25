import { expect, open, test } from "nsh/test";
import type { Article, ArticleBody, Feed, Folder } from "./src/store/db";

interface Seed {
  folders: Folder[];
  feeds: Feed[];
  articles: Article[];
  bodies: Record<string, string | ArticleBody>;
}

function article(
  id: string,
  feedId: string,
  title: string,
  date: string,
  read: boolean,
  starred: boolean,
): Article {
  return {
    id,
    feedId,
    guid: id,
    title,
    link: `https://example.com/${id}`,
    publishedAt: date,
    summary: `摘要 ${title}`,
    sourceKind: "markdown",
    read,
    starred,
  };
}

const seed: Seed = {
  folders: [
    { id: "d1", name: "技术", order: 0 },
    { id: "d2", name: "随笔", order: 1 },
  ],
  feeds: [
    { id: "f1", url: "https://a.example/feed", title: "源码阅读", folderId: "d1" },
    { id: "f2", url: "https://b.example/feed", title: "设计日志", folderId: "d2" },
  ],
  articles: [
    article("a1", "f1", "工程治理", "2026-12-03T00:00:00.000Z", false, false),
    article("a2", "f1", "编译器笔记", "2026-12-02T00:00:00.000Z", false, true),
    article("a3", "f2", "暗色模式实践", "2026-12-01T00:00:00.000Z", true, false),
  ],
  bodies: {
    a3: { body: "缓存正文 海内存知己", sourceKind: "markdown", contentSrc: null },
  },
};

const FEED_XML = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>新订阅源</title>
  <link>https://new.example</link>
  <item>
    <title>新文章标题</title>
    <link>https://new.example/1</link>
    <guid>new-1</guid>
    <pubDate>Thu, 04 Dec 2026 00:00:00 +0000</pubDate>
    <description>新文章摘要</description>
  </item>
</channel></rss>`;

function EMPTY_FEED(title: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>${title}</title><link>https://example.com</link></channel></rss>`;
}

function openApp(
  overrides: Partial<Seed> = {},
  storage: Record<string, string> = {},
  options: { width?: number } = {},
) {
  return open("./src/screens/TestHarness.tsx", {
    platform: "ios",
    colorScheme: "light",
    width: options.width ?? 390,
    height: 844,
    storage: {
      "feedlet.testSeed": JSON.stringify({ ...seed, ...overrides }),
      ...storage,
    },
    network: {
      "GET https://new.example/feed.xml": { body: FEED_XML },
      // The launch refresh touches the seeded feeds; keep it quiet.
      "GET https://a.example/feed": { body: EMPTY_FEED("源码阅读") },
      "GET https://b.example/feed": { body: EMPTY_FEED("设计日志") },
      "GET https://example.com/auto": {
        body: "<html><body><article><p>自动获取的全文内容</p></article></body></html>",
        headers: { "content-type": "text/html" },
      },
    },
  });
}

test("lists seeded articles and filters unread and offline from the list header", async () => {
  const app = await openApp();
  expect(app.texts()).toContain("工程治理");
  expect(app.texts()).toContain("全部文章");

  await app.press("id:filter-unread");
  expect(app.texts()).not.toContain("暗色模式实践");
  expect(app.texts()).toContain("工程治理");

  await app.press("id:filter-offline");
  expect(app.texts()).toContain("暗色模式实践");
  expect(app.texts()).not.toContain("工程治理");
});

test("fetches the full text automatically when an article is opened online", async () => {
  const auto = article("a4", "f1", "自动全文", "2026-12-04T00:00:00.000Z", false, false);
  auto.link = "https://example.com/auto";
  auto.sourceKind = "html";

  const app = await openApp({ articles: [...seed.articles, auto] });
  await app.press("id:article-row-a4");
  await app.waitFor("text:自动获取的全文内容");
  expect(app.shows("id:article-body")).toBe(true);
});

test("opens a cached article while offline and returns to the list", async () => {
  const app = await openApp();
  await app.setNetworkState({ kind: "none" });
  expect(app.shows("id:offline-banner")).toBe(true);

  await app.press("id:article-row-a3");
  expect(app.shows("id:article-body")).toBe(true);
  expect(app.texts()).toContain("暗色模式实践");
  expect(app.texts()).toContain("缓存正文 海内存知己");

  await app.press("id:back-to-list");
  expect(app.shows("id:article-body")).toBe(false);
});

test("subscribes to a new feed from the drawer", async () => {
  const app = await openApp();
  await app.press("id:open-drawer");
  await app.press("id:open-add-dialog");
  await app.type("id:feed-url", "https://new.example/feed.xml");
  await app.press("id:save-feed");
  await app.waitFor("text:新文章标题");
  expect(app.shows("id:add-feed-dialog")).toBe(false);
});

test("unsubscribing keeps articles by default", async () => {
  const app = await openApp();
  await app.press("id:open-drawer");
  await app.press("id:nav-feed-f1");
  await app.press("id:open-drawer");
  await app.press("id:manage-feed-f1");
  await app.press("id:unsubscribe-feed");
  await app.press("id:unsubscribe-keep");

  expect(app.texts()).not.toContain("源码阅读");
  expect(app.texts()).toContain("工程治理");
});

test("search matches cached body text and the theme toggle persists", async () => {
  const app = await openApp();
  await app.type("id:search-input", "海内存知己");
  expect(app.texts()).toContain("暗色模式实践");
  expect(app.texts()).not.toContain("工程治理");

  await app.press("id:open-drawer");
  await app.press("id:toggle-theme");
  expect(app.storage()["feedlet.theme"]).toBe("dark");

  await app.press("id:toggle-font");
  expect(app.storage()["feedlet.font"]).toBe("mono");
});

test("toggles folder chevron collapse state and aligns sidebar counts vertically", async () => {
  const uncatFeed: Feed = {
    id: "f3",
    url: "https://c.example/feed",
    title: "这是一个非常长的未分类订阅源标题用来测试截断与右对齐",
    folderId: null,
  };
  const uncatArticle = article(
    "a5",
    "f3",
    "未分类文章",
    "2026-12-04T00:00:00.000Z",
    false,
    false,
  );
  const app = await openApp({
    feeds: [...seed.feeds, uncatFeed],
    articles: [...seed.articles, uncatArticle],
  });

  await app.press("id:open-drawer");

  const smart = app.layout("id:count-smart-all");
  const folder = app.layout("id:count-folder-d1");
  const feed = app.layout("id:count-feed-f1");
  const uncat = app.layout("id:count-uncategorized");
  const uncatFeedCount = app.layout("id:count-feed-f3");
  expect(smart).not.toBeNull();
  expect(folder).not.toBeNull();
  expect(feed).not.toBeNull();
  expect(uncat).not.toBeNull();
  expect(uncatFeedCount).not.toBeNull();

  const rightEdge = (box: NonNullable<typeof smart>) =>
    Math.round(box.x + box.width);
  expect(rightEdge(folder!)).toBe(rightEdge(smart!));
  expect(rightEdge(feed!)).toBe(rightEdge(smart!));
  expect(rightEdge(uncat!)).toBe(rightEdge(smart!));
  expect(rightEdge(uncatFeedCount!)).toBe(rightEdge(smart!));

  expect(app.shows("id:nav-feed-f1")).toBe(true);
  expect(app.accessibility("id:toggle-folder-d1")?.label).toBe("折叠分类 技术");

  await app.press("id:toggle-folder-d1");
  expect(app.shows("id:nav-feed-f1")).toBe(false);
  expect(app.accessibility("id:toggle-folder-d1")?.label).toBe("展开分类 技术");

  await app.press("id:toggle-folder-d1");
  expect(app.shows("id:nav-feed-f1")).toBe(true);
  expect(app.accessibility("id:toggle-folder-d1")?.label).toBe("折叠分类 技术");
});
