# 001.002 — 范围与关键决策归档

## Context

2026-12-07 的讨论把 000-plan.md 中几项"待验证/待定"收敛成了可执行决定。用户明确要求把第 2 项（导航与页面状态）和第 9 项（搜索 / 导入）留到后续讨论，本文件只归档已确认的部分，并同步到 `AGENTS.md` 与 `nsh.json`。

## Change

| 项 | 决策 | 落地位置 |
| --- | --- | --- |
| app id | `com.effort.feedlet`，iOS bundle id / Android application id 共用；决定 Storage 与 dataDir 命名空间，上线后不改 | `nsh.json`（已改） |
| 刷新时机 | 启动后自动刷新一次，之后靠手动下拉刷新；不依赖后台定时刷新。每个 feed 的抓取结果在一个事务里写入 | 计划新增的 `src/store/` 与 `ext/feedlet-store/`（尚未创建） |
| 正文图片 | Rust store 下载图片到 `${dataDir}`，把 HTML 中的相对/远程 `src` 改写为绝对本地路径；需要 `capabilities.fs.read: ["${dataDir}"]` 才能显示本地图片，但 TSX 仍不用 `fs/promises` | `AGENTS.md`；Rust 侧实现待做 |
| 删除订阅源 | UI 给选择项，默认只删订阅源、保留文章；用户明确选择"同时删除文章"才删 | `AGENTS.md`；UI 待做 |
| 列表与查询 | DB 接口支持按 feed / 文件夹 / 未读过滤、`publishedAt` 排序、keyset 分页；正文按需从 `article_bodies` 取 | `AGENTS.md`；接口待做 |
| 无障碍与文案 | 使用 token 颜色、`fontScale()`、`reduceMotion()`、安全区；文案集中到 `nsh/i18n` 的 `t()` / `locales/`，便于以后加语言 | `AGENTS.md`；实现待做 |
| http 源 | 支持用户填 `http://`，Android 配 `android.usesCleartextTraffic: true` | `nsh.json`（已改） |
| 搜索 / OPML | 首版不做 FTS5 和 OPML 导入，但表结构不堵死后续扩展 | 000-plan.md Non-goals |
| schema 迁移 | 首版用 `PRAGMA user_version` 管理版本 | `AGENTS.md`；实现待做 |

## Refs

jj working copy `ksynovxp`（未提交）；无 GitHub PR。`AGENTS.md`、`nsh.json` 已按本表更新；代码尚未改造。

## Current state（2026-12-07）

`nsh.json` 的 id 已是 `com.effort.feedlet` 并开启 Android 明文流量；`AGENTS.md` 已同步全部已确认决策；`docs-ai/001-mobile-sqlite-store/000-plan.md` 的 Open questions 与 Amendments 已更新。Rust nshm、SQLite 表和 UI 均未实现。第 2 项与第 9 项待讨论。
