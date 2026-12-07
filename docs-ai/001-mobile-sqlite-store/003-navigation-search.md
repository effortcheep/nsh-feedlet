# 001.003 — 导航结构与首版全文搜索

## Context

用户确认了之前留下的第 2 项（导航与页面状态）按推荐方案执行，第 9 项拆开处理：首版做正文全文搜索，OPML 导入/导出仍不做。同时 002 中"图片下载到本地"的要求意味着需要修正 000-plan 里"不配 `capabilities.fs`"的旧描述。

## Change

| 项 | 决策 |
| --- | --- |
| 顶部 Tab | `nsh/mobile` 的 `TabBar`：`阅读` / `订阅` / `设置` 三个；星标是阅读页筛选项，不单独占 tab |
| 导航栈 | 全局一个 `createNavStack` + `NavStack`；切 tab 用 `setRoutes([根route])` 回该 tab 根页面，不保留各自栈 |
| Route 形状 | 判别联合，只带 `id` / `filter`，不带 article 对象；页面按 id 从 store 读数据，避免拿到过期对象 |
| 页面状态 | 页面在栈中保持挂载、pop 后局部状态消失；全局 signal 只放 `activeTab` / `listFilter` / `theme`，临时输入和弹层开关放页面局部 |
| 模态流程 | 添加/删除订阅源用 `Dialog` / `Sheet`，不 push 成页面；Android 返回键先关弹层，再让 `NavPage` pop |
| 搜索 | 首版做：FTS5 虚表 + 触发器同步 `articles` / `article_bodies`，`MATCH` + `bm25()` 排序，只回查 id 再取文章 |
| 中文检索 | 采用 `tokenize="trigram"` 支持子串匹配；bundled SQLite 版本是否支持随 spike 验证 |
| OPML | 首版不做导入/导出，后续需要时另开 amendment |
| 能力修正 | 图片落盘展示需要 `capabilities.fs.read: ["${dataDir}"]`；TSX 仍不用 `fs/promises` |

## Refs

jj working copy `ksynovxp`（未提交）；无 GitHub PR。`AGENTS.md` 与 000-plan.md 已按本表同步；Rust nshm、FTS5 表和页面均未实现。

## Current state（2026-12-07）

000-plan.md 的 Non-goals、Design/Approach、Open questions 已修正：FTS5 从"不做"改为纳入首版，导航方案已定，OPML 仍延后；Amendments 加了本条索引。代码尚未改造。
