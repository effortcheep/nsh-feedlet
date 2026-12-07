import { expect, test } from "nsh/test";
import fixtureUrl from "./fixtures/onevcat-atom.xml?url";
import { parseFeed } from "./parse";

test("parses the real onevcat Atom fixture", async () => {
  const response = await fetch(fixtureUrl);
  expect(response.status).toBe(200);
  const xml = await response.text();
  const feed = parseFeed(xml, "https://onevcat.com/feed.xml");
  expect(feed.title).toBe("OneV's Den");
  expect(feed.entries).toHaveLength(5);
  for (const entry of feed.entries) {
    expect(entry.title.length > 0).toBe(true);
    expect(entry.summary.length > 0).toBe(true);
    expect(entry.publishedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(entry.contentSrc ?? "").toMatch(/^https:\/\/onevcat\.com\//);
  }
  expect(feed.entries[0]!.contentSrc).toBe(
    "https://onevcat.com/2026/12/surviving-large-codebases-1/",
  );
  expect(feed.entries[0]!.content ?? "").toBe("");
});

test("handles RSS 2.0, RDF, JSON Feed and malformed fields", () => {
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
  <rss version="2.0"><channel><title>示例 &amp; 日志</title><link>/</link>
    <item><title>一 &lt;二&gt;</title><link>/posts/1</link>
      <guid>abc-1</guid><pubDate>not a date</pubDate>
      <description><![CDATA[<p>摘要 <img src="/a.png"/></p>]]></description>
      <content:encoded><![CDATA[<p>正文 &amp; 更多</p>]]></content:encoded>
    </item>
    <item><title>只有标题</title></item>
  </channel></rss>`;
  const parsed = parseFeed(rss, "https://example.com/feed.xml");
  expect(parsed.title).toBe("示例 & 日志");
  expect(parsed.entries).toHaveLength(2);
  expect(parsed.entries[0]!.guid).toBe("abc-1");
  expect(parsed.entries[0]!.title).toBe("一 <二>");
  expect(parsed.entries[0]!.publishedAt).toBe("");
  expect(parsed.entries[0]!.link).toBe("https://example.com/posts/1");
  expect(parsed.entries[0]!.summary).toContain("https://example.com/a.png");
  expect(parsed.entries[0]!.content).toBe("<p>正文 &amp; 更多</p>");
  expect(parsed.entries[0]!.sourceKind).toBe("html");

  const rdf = `<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <channel><title>RDF 源</title><link>https://rdf.example/</link></channel>
    <item><title>RDF 条目</title><link>https://rdf.example/1</link>
      <dc:date xmlns:dc="http://purl.org/dc/elements/1.1/">2026-01-02T03:04:05Z</dc:date>
    </item></rdf:RDF>`;
  const fromRdf = parseFeed(rdf, "https://rdf.example/feed");
  expect(fromRdf.title).toBe("RDF 源");
  expect(fromRdf.entries).toHaveLength(1);
  expect(fromRdf.entries[0]!.publishedAt).toBe("2026-01-02T03:04:05.000Z");

  const jsonFeed = JSON.stringify({
    version: "https://jsonfeed.org/version/1.1",
    title: "JSON 源",
    home_page_url: "https://json.example/",
    items: [
      { id: "j1", title: "第一条", url: "/1", content_html: "<p>正文</p>", date_published: "2026-02-03" },
      { title: "没有 id" },
    ],
  });
  const fromJson = parseFeed(jsonFeed, "https://json.example/feed.json");
  expect(fromJson.title).toBe("JSON 源");
  expect(fromJson.entries).toHaveLength(2);
  expect(fromJson.entries[0]!.sourceKind).toBe("html");
  expect(fromJson.entries[0]!.link).toBe("https://json.example/1");
  expect(fromJson.entries[1]!.guid).toBe("");

  expect(parseFeed("<rss><channel>").entries).toHaveLength(0);
  expect(parseFeed("{broken json").entries).toHaveLength(0);
  expect(parseFeed("").entries).toHaveLength(0);
});
