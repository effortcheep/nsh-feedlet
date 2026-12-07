# 001.005 — 数据层实现

## Context

按 000-plan 及 002/003/004 的决定，把 Android spike 扩展为完整数据层：SQLite 唯一数据源、FTS5 中文全文搜索、RSS/Atom/RDF/JSON Feed 解析、条件请求与正文二次抓取、图片缓存。实现由独立上下文的 agent 完成，UI 由另一个独立上下文的 agent 接着做。

## Change

| 范围 | 结果 |
| --- | --- |
| `ext/feedlet-store/src/lib.rs` | `Store.request(route, json)` 同步窄接口；`init`、feeds/folders/articles CRUD、`search`、`sync.feed`、`images.save`；事务、去重、迁移、FTS5 trigram 同步 |
| `src/store/db.ts` | TSX 侧类型化 facade；手机端读 `process.dataDir` 调 native，headless 用同 API 的内存实现（`seedMemoryStore`） |
| `src/rss/parse.ts` | 纯函数解析 RSS 2.0 / Atom / RDF / JSON Feed，保留 Atom `content src`；坏字段容错 |
| `src/rss/fetch.ts` | `fetchFeed` 条件请求/304、`fetchArticle`、`fetchImageBase64`、`cacheArticleImages`、并发上限与超时 |
| 测试 | Rust 单测覆盖建表/迁移、去重、删除双分支、分页、FTS 中文子串；TSX 测试解析真实 onevcat fixture；`nsh test` 15/15 通过 |

## Refs

jj change `vzkttlzt`（`feat(store): implement sqlite feed store and rss pipeline`，未提交）；无 GitHub PR。

## Current state（2026-12-07）

数据层文件已落地，`nsh check` / `nsh test` 通过。UI agent 已基于本层的同步 API 完成页面实现（见 [002-ui-implementation.md](../../002-design-feedlet-ui-reference/002-ui-implementation.md)）。

## Deviations from plan / Open questions

- native 模块保持同步：004 中 `blocking` + 响应式写回会 panic，安全异步封装待定。
- 新数据层尚未在真机全流程复验：最后一次 `nsh run --target android` 因设备在权限弹窗点了拒绝而安装失败（`INSTALL_FAILED_ABORTED`），需要用户允许后重试。
- iOS 目标与 `nsh package --target android` 仍未验证；app id 商店查重与文章保留策略仍未定。
