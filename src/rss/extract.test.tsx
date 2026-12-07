import { expect, test } from "nsh/test";
import { ARTICLE_PAGE as page } from "./fixtures/article-page";
import { extractArticleHtml } from "./extract";

test("extracts the prose container without site chrome", () => {
  const html = extractArticleHtml(
    page,
    "https://onevcat.com/2026/12/demo/",
    "测试文章标题",
  );

  expect(html).toContain("第一段正文");
  expect(html).toContain("第三段正文");
  // Navigation, the page's own headline and scripts stay out.
  expect(html).not.toContain("分类");
  expect(html).not.toContain("归档");
  expect(html).not.toContain("<h1");
  expect(html).not.toContain("console.log");
  // Links and images become absolute so the reader works offline.
  expect(html).toContain('href="https://onevcat.com/2026/10/next/"');
  expect(html).toContain('src="https://onevcat.com/assets/images/demo.png"');
  expect(html).toContain('href="https://example.com/abs"');
});

test("rewrites Rouge tables into one highlighted code block", () => {
  const html = extractArticleHtml(
    page,
    "https://onevcat.com/2026/12/demo/",
    "测试文章标题",
  );

  // One <pre><code> with the language, no line-number gutter, no table.
  expect(html).toContain('<code class="language-swift">');
  expect(html).not.toContain("rouge-table");
  expect(html).not.toContain("lineno");
  expect(html).toContain("documentView.addSubview(view)");
  expect(html.match(/<pre>/g)?.length).toBe(1);
});
