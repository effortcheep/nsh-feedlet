import { expect, test } from "nsh/test";
import { htmlToText } from "./text";

test("feed summaries render as plain text without markup", () => {
  expect(
    htmlToText('<p>你好 &amp; <a href="https://example.com">世界</a></p><script>bad()</script>'),
  ).toBe("你好 & 世界");
  expect(htmlToText("纯文本摘要")).toBe("纯文本摘要");
  expect(htmlToText("<div><br></div>")).toBe("");
  expect(htmlToText(null)).toBe("");
});
