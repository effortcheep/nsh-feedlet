# 002.007 — 阅读进度记忆与进度条位置

## Context

用户希望：看到 34% 的文章，下次进来仍从 34% 继续；并把进度条从工具栏上方移到工具栏下方（紧贴正文）。

## Change

| 项 | 实现 |
| --- | --- |
| 数据 | SQLite `articles` 增加 `scroll_y`（绝对偏移，点）与 `progress`（0..1）两列，`SCHEMA_VERSION` 升到 2，旧库 `ALTER TABLE` 迁移；新路由 `articles.progress` 写入，`articles.get/list` 回传。TS facade 增加 `saveArticleProgress(id, scrollY, progress)`，headless 内存实现同 API |
| 保存 | `ReaderPane` 的 `onScroll` 计算比例并更新进度条，防抖 300ms 后写库；`restoring` 标志避免程序化恢复滚动时重复写入 |
| 恢复 | 打开文章时 effect 记录 `restoredFor(id)`，等正文出现后 `scrollTo({ y: scrollY, animated: false })`；返回列表时重置，下次再进同一篇仍恢复 |
| 位置 | 进度条从状态栏/工具栏上方移到工具栏与正文之间；初始比例读库里的 `progress` |

## Refs

jj working copy（接在 committed `xxvrvuyw` 之后），无 GitHub PR。关键文件：`ext/feedlet-store/src/lib.rs`、`src/store/db.ts`、`src/components/ReaderPane.tsx`、`src/store/db.test.tsx`。

## Current state（2026-12-08）

`nsh check` 通过，`nsh test` 23/23 通过（新增「进度按文章保存」用例）。旧库升级路径已在代码里处理，真机已有库会自动加列。

## Open questions

- 绝对偏移在字号变化后会略有偏差（比例仍显示正确）；是否改为按段落锚点恢复待定。
- 真机视觉验证待设备权限弹窗允许后补做。
