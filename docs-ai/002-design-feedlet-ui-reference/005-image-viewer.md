# 002.005 — 文章图片全屏查看

## Context

原型只有网页里的 `<img>`，点不开；移动端阅读时图片常常太小（例如 onevcat 文章里的四象限 SVG 示意图）。需求：点文章内的图片可以放大查看。

## Change

| 项 | 实现 |
| --- | --- |
| 触发 | `TextView` 的 `onImagePress`（不在链接里的图片才会报告）把 `{ src, alt }` 写进 `state.ts` 的 `imageViewer` |
| 覆盖层 | `src/components/ImageViewer.tsx`：黑底全屏、图片 `objectFit: "contain"` 按窗口尺寸适配、外层 `Scroll` 开 `maximumZoomScale={4}` 支持双指缩放；右上角关闭按钮（尊重状态栏安全区）、底部显示 alt 文案 |
| 关闭 | 点图片或黑底、关闭按钮、Android 返回键（`Main` 的 `BackHandler` 里优先于弹层/抽屉处理） |
| 层级 | 由 `Main` 在根层渲染（和分类浮层同一模式），不受阅读页裁剪影响 |

## Refs

jj working copy（接在 `xxvrvuyw` 之后），无 GitHub PR。关键文件：`src/components/ImageViewer.tsx`、`src/state.ts`、`src/screens/Main.tsx`、`src/components/ReaderPane.tsx`。

## Current state（2026-12-08）

`nsh check` 通过，`nsh test` 20/20 通过。真机（V2301A）验证：点 onevcat 文章的「认知四象限」SVG 后打开全屏查看器，图片完整居中、底部显示 alt，点图片或右上角 X 都能关闭；缩放走 `Scroll` 的系统捏合。

## Open questions

- 是否加双击放大/左右滑动切换同篇文章的多张图片（原型没有，暂未做）。
- 图片加载失败时没有占位提示（本地缓存缺失时会显示空白）。

## 追加（2026-12-08）：代码块与列表选中态

- **代码块**：Jekyll/Rouge 把代码块写成「行号列 + 代码列」的 `<table class="rouge-table">`，`TextView` 会当成表格渲染，于是行号挤成一列、行距崩坏。`src/rss/extract.ts` 新增 `normalizeCodeBlocks`：识别 `<div class="language-<lang> highlighter-rouge">`，取 `rouge-code` 单元格的纯文本，重写成 `<pre><code class="language-<lang>">`；行号列与 `highlighter-rouge` 内联 code 的包装类一并清掉。`TextView` 按语言自动高亮（Swift 代码实测 `init` 紫、类型蓝、注释灰）。旧缓存正文在渲染时也会走一遍这个归一化（幂等），不必重新抓取。
- **列表选中态**：从阅读页返回列表（`列表` 按钮或 Android 返回）时把 `selectedArticleId` 置空，列表行不再残留高亮；宽屏双栏的选中态保留。
- 测试：`src/rss/extract.test.tsx` 增加一条 Rouge 表格归一化的断言，`nsh test` 21/21 通过。

## 追加（2026-12-08）：inline code 换行与列表点击高亮

- **inline code 行尾空块**：`proseStyles` 的 `code` part 原本带 `paddingLeft/Right/Top/Bottom` 和 `borderRadius`。`TextView` 把跨行 inline code 拆成多个片段，行尾的空片段也会带上 padding 和背景，于是在行末出现一个多余的灰色小块。改成只保留 `backgroundColor` + 等宽字 + 字号，不再有空块，原型里的浅灰底色仍在。
- **列表点击高亮**：返回列表时清掉 `selectedArticleId`（不留持久高亮）；点击时的短暂反馈由 `pressedArticleId` 承担（`onPressDown` 写入，`onPressUp` 清除；`onPress` 也写入并用 260ms 定时器兜底，避免某些后端不派发 press-down/up）。`class` 绑定同时看 `selectedArticleId` 和 `pressedArticleId`。
- 验证：`nsh check` 通过，`nsh test` 21/21 通过；真机截图确认 inline code 行尾不再有空块。
