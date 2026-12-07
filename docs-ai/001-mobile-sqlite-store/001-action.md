# 001 — 移动端 SQLite 离线存储与正文渲染: Action Log

## Timeline

| Date | Change | Ref |
| --- | --- | --- |
| 2026-12-07 | 建立计划：只发 iOS/Android，mixed app + Rust SQLite | `000-plan.md` |
| 2026-12-07 | 归档 app id、刷新、图片、删除源、分页、http 等决策 | `002-scope-decisions.md` |
| 2026-12-07 | 确定导航方案与首版 FTS5，OPML 延后 | `003-navigation-search.md` |
| 2026-12-07 | Android 真机 spike 验证 rusqlite / dataDir / trigram | `004-android-spike.md`，jj `strponts` |
| 2026-12-07 | 实现完整数据层（SQLite 路由、RSS 解析/抓取、图片缓存、headless facade） | `005-data-layer-implementation.md`，jj `vzkttlzt` |
| 2026-12-07 | UI 按 002 映射落地，使用本层 API | [002-ui-implementation.md](../../002-design-feedlet-ui-reference/002-ui-implementation.md)，jj `xxvrvuyw` |

## Outcome & current state（as of 2026-12-07）

数据层在 `ext/feedlet-store/src/lib.rs`，TSX facade 在 `src/store/db.ts`，解析与抓取在 `src/rss/`。`nsh check` 通过，`nsh test` 19 项全通过（含 Rust 单测、解析 fixture、UI 流程）。导航、正文渲染和页面已实现，见 002 的实施记录。

## Deviations from plan

- 原计划 DB 工作放 `blocking(...)`；真机 spike 发现异步结果写响应式图会 panic，改为同步 native module 方法。
- 原计划 Rust 侧读 `data_dir()`；改为 TSX 传 `process.dataDir`。
- 首版未做 OPML 导入/导出（计划已延后）。

## Open questions

- native 模块的安全异步封装方式。
- iOS 目标与正式打包；app id 商店查重；文章保留策略。
- 新 UI/数据层在真机上的全流程联调（需用户在 Android 权限弹窗点允许）。
