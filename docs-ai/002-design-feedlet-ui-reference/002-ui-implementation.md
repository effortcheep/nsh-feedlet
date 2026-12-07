# 002.002 — nsh 手机端 UI 实现

## Context

原型 `design-feedlet/` 只作参考；按 001 已定的导航与数据方案，在 nsh TSX 中实现手机端阅读器。实现由独立上下文的 agent 完成，数据层 API 见 `src/store/db.ts`。

## Change

| 模块 | 结果 |
| --- | --- |
| 壳 | `App.tsx` 调 `initStore()` 并 mount `src/screens/Root.tsx`：3 个 TabBar + 一个全局 NavStack |
| 阅读 | `src/screens/ReadScreen.tsx`：智能视图 all/unread/starred/离线、分类/源过滤、FTS5 搜索、`List` 虚拟化、下拉刷新、空态与离线横幅 |
| 文章 | `src/screens/ArticleScreen.tsx`：`Scroll` + `TextView` 渲染 markdown/html，已读/星标、字号气泡、阅读进度、上下篇、正文/图片缓存与外链白名单 |
| 订阅 | `src/screens/FeedsScreen.tsx`：分类与订阅源管理、添加/管理弹层，退订默认保留文章 |
| 设置 | `src/screens/SettingsScreen.tsx`：system/light/dark 主题，选择存 `Storage` |
| 测试 | `App.test.tsx` 用 `seedMemoryStore` 覆盖过滤、打开缓存文章、添加订阅源、退订保留文章、搜索与主题持久化 |

## Refs

jj change `xxvrvuyw`（`feat(ui): build mobile reader UI from design reference`，未提交）；无 GitHub PR。

## Current state（2026-12-07）

`nsh check` 通过；`nsh test` 19 项全通过。原型中的桌面三栏、快捷键、强制 Markdown、手动离线标记未移植（按 000-plan 的取舍表）。真机全流程联调未完：最后一次 `nsh run --target android` 因设备权限被拒而安装失败，需用户允许后重试。

## Open questions

- 字体气泡/阅读进度/专注模式等在手机上的细节是否继续打磨。
- 真机网络抓取正文与图片缓存后的离线展示仍需联调。
