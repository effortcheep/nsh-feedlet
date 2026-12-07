# 002.004 — 图标改本地 SVG、字体改系统、异步操作补 loading

## Context

1:1 还原之后的三项收尾：图标从 Canvas 绘制换成 lucide 官方 SVG 资源；不再随包字体，改用系统字体；耗时操作（抓取、缓存、保存）补齐 loading 与禁用反馈。三项分别由独立上下文的 subagent 完成，父会话只做验收与文档同步。

## Change

| 项 | 决策与实现 |
| --- | --- |
| 图标 | 34 个 lucide-static SVG 存进 `assets/icons/`（保留 `stroke="currentColor"`、`stroke-width="2"`），另加 `star-filled.svg` 作填充变体；`src/components/Icon.tsx` 改为静态 import + `<Image style={{ width, height, tintColor }}>`，`tone` 仍映射主题 token，渲染时读 `colorScheme()` 跟随明暗；`src/components/iconPaths.ts` 删除。`Icon` 的 props 与 `IconName` 保持不变 |
| 字体 | 删除 `src/fonts.ts`、`assets/fonts/*.woff2` 与两份 OFL；`nsh.json` 的 `theme` 只留 `font-serif: "serif"`，`tailwind.fontFamily` 只留 `serif`，`font-sans` / `font-mono` 走系统默认；`readerProse.ts` 的等宽字体改为 `monospace`。`assets/licenses/ISC-Lucide.txt` 保留 |
| Loading | 新增 `src/components/Spinner.tsx`（`loaderCircle` + `animate-spin`）；`state.ts` 增加 `cachingArticles`、`fetchingArticleId`（派生 `fetchingFullText()`）。刷新、批量离线缓存、抓取全文、离线保存、添加订阅、立即更新、该源全部离线缓存都在等待期间换 Spinner、禁用重复点击、文案改为「正在…/抓取中…/保存中…」；`sync.ts` 的批量缓存失败改为返回失败结果，所有异步路径用 `try/finally` 复位 |

## Refs

jj working copy（接在 `xxvrvuyw` 之后），无 GitHub PR。关键文件：`assets/icons/`、`src/components/{Icon,Spinner}.tsx`、`src/state.ts`、`src/components/{ArticleList,ReaderPane,AddFeedDialog,ManageFeedDialog,Sidebar}.tsx`、`src/sync.ts`、`nsh.json`。

## Current state（2026-12-08）

`nsh check` 通过，`nsh test` 20/20 通过。真机（V2301A）验证：列表/抽屉/阅读页图标为 SVG 且随主题着色；标题与正文使用系统字体、品牌与正文衬线仍是系统 serif；点刷新时按钮变成旋转的 `loaderCircle`；抓取全文、离线缓存、添加订阅等按钮在等待期间显示 Spinner 并禁用。

## Deviations from plan

- `Icon` 的 `strokeWidth` 参数保留但不再生效（SVG 内固定为 2）；`ReaderPane` 里 `bookOpen` 原先传 `1.5`，现在按 2 绘制。
- 本轮未新增自动化测试覆盖 loading 状态（现有 20 项测试全部保留并通过）。

## 后续修正（2026-12-08）

- 字体改为全局两档：`system` / `mono`，侧栏底部的 `T` 按钮切换并持久化到 `Storage` 的 `feedlet.font`；根视图用 `font-mono` class 绑定，子元素继承。删掉了组件里所有 `font-serif` / `font-mono` 混用（代码块仍等宽），阅读页排版浮窗只保留字号大小。
- 修复图标不跟随明暗切换：`tintColor` 原来在组件体里算好（组件只运行一次），改为在 `style` 表达式里调用读 `colorScheme()`/`token()` 的函数；侧栏「添加订阅」的加号在两个模式下颜色都正确了。
- `App.test.tsx` 增加了字体切换持久化的断言。

## Open questions

- 是否需要为 loading 状态补 UI 测试（例如断言刷新期间出现 Spinner）。
- iOS 目标与正式打包仍未验证。
