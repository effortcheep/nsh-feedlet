# 001 — 移动端 SQLite 离线存储与正文渲染: Plan

| | |
| --- | --- |
| **Status** | Implemented（数据层与 UI 已落地；打包 / iOS / 异步封装仍待验证） |
| **Anchor date** | 2026-12-07 |
| **Primary PRs** | 无（本仓库用 jj，暂无远端 PR） |
| **Related** | `AGENTS.md`，https://nsh.dev/docs/nshm.md ，https://nsh.dev/docs/device-and-environment.md ，https://nsh.dev/elements/text-view.md |

## Background

feedlet 是 iOS/Android 上的 RSS 阅读器：用户自填订阅源、分类整理、离线阅读，正文可能是 HTML 或 Markdown。
当前仓库只有 nsh 脚手架（`App.tsx`、`App.test.tsx`、`nsh.json`），还没有订阅、解析和存储实现。已先同步 `AGENTS.md` 描述目标架构，但代码尚未改造。

nsh 的运行时约束决定了不能照搬 Web 方案：

| 约束 | 影响 |
| --- | --- |
| `Storage` 全 app 上限 5 MB，只存字符串 | 放得下配置和索引，放不下大量正文；分片和 LRU 会持续搬运索引 |
| `fs/promises` 在 iOS/Android 抛 `ERR_FEATURE_UNAVAILABLE_ON_PLATFORM` | 不能用文件落盘存正文 |
| 没有 `document` / `DOMParser` / `XMLHttpRequest` | RSS/Atom/RDF 必须自己解析 |
| 手机端没有 Web 页面 base | feed 里的相对图片/链接地址必须在抓取层补成绝对 URL |

实测样例 `https://onevcat.com/feed.xml`（2026-12-07）：Atom，5 条 entry，整份 9.7 KB；正文不在 feed 里，只有 `<content src="..."/>` 和纯文本 `<summary>`。文章页抽出正文容器后约 26 KB HTML，含 32 个相对 URL 和明暗成对图片。因此"正文"必须支持二次抓取和缓存，且不能把 HTML 当成小数据处理。

## Goals

- 本地库作为订阅源、分类、文章元数据、正文和阅读状态的**唯一数据源**，不受 5 MB 限制。
- 启动即可从本地库渲染订阅源和文章列表；断网时静默降级到缓存，只在出错的订阅源上标记错误。
- 稳定 id 去重；`ETag` / `Last-Modified` 条件请求，`304` 不改数据。
- 正文按文章链接懒抓并缓存；原始形态（HTML 或 Markdown）原样保存，交给 `TextView` 渲染。
- TSX 与 Rust 之间只暴露窄小的 JSON 接口；UI 代码不写 SQL，Rust 代码不写 UI。
- 首版提供正文全文检索：FTS5 虚表 + 触发器同步，`bm25()` 排序；标题/摘要/正文都能搜。
- 测试覆盖解析、分类过滤、打开文章、断网读缓存、全文搜索，以及数据库去重/迁移。

### Non-goals

- 不做 Web、桌面或 TUI 目标，不写 Web 兜底存储；`process.dataDir` 在目标平台始终可用。
- 不写自己的 Markdown 渲染器，不做 HTML→Markdown 转换：`TextView` 同时支持 `markdown` 和 `html`。
- 首版不做 OPML 导入 / 导出；FTS5 全文检索已纳入首版范围。
- 不提交个人订阅源列表、token 或其他密钥。

## Design / Approach

1. **项目形态**：把当前 TSX app 改成 nsh mixed app。计划新增一个 Rust nshm（目录名暂定 `ext/feedlet-store`，尚未创建），用 `rusqlite` 打开宿主提供的 `data_dir()` 下的数据库，通过 `#[native_module("feedlet-store")]` 注册，`#[module]` 暴露方法；耗时 DB 工作放进 `blocking(...)`。TSX 侧经一条窄接口调用，例如 `Store.request(route, json)`，返回 JSON 字符串。`nsh.json` 用 path dependency 声明该 crate，类型声明由 nsh 生成。
2. **表结构**（计划，尚未创建）：`feeds`（url、title、folder_id、etag、last_modified、last_fetched_at、error）、`folders`（name、sort_order）、`articles`（feed_id、guid、title、link、published_at、summary、source_kind、read、starred）、`article_bodies`（id、body）。正文单独一张表，列表查询不拖出正文。
3. **去重与更新**：id 优先取 feed 的 guid/id，其次 link，最后标题+日期 hash；用 `INSERT ... ON CONFLICT DO UPDATE`。刷新保存并发送条件请求头，`304` 时不动正文。
4. **抓取与解析**：计划在现有入口之外拆出 `src/rss/`（手写 XML tokenizer/状态机和样例 fixtures）与 `src/store/`（signal 状态 + 对 Rust store 的薄封装）；两者均为计划新增路径，目前不存在。parser 容错处理 RSS 2.0 / Atom / RDF，包含 Atom `content src` 这类外链正文形态。
5. **正文渲染**：阅读页按 `source_kind` 把缓存的原文传给 `<TextView markdown={...} />` 或 `<TextView html={...} />`（`nsh/base`），外层用 `Scroll`。渲染前把相对 `href`/`src` 按文章 URL 绝对化、去掉页面导航杂质、按 `colorScheme()` 从明暗成对图片中选一张；链接用 `links="open"` 或 `onLinkPress` 配合 `openUrl` capability。
6. **偏好与能力**：`Storage` 只保留主题选择等极小偏好；`nsh.json` 配 `network.hosts: ["*"]`（任意用户源和正文远程图片）与 `openUrl.schemes`。正文图片下载到 `${dataDir}` 后需要 `capabilities.fs.read: ["${dataDir}"]` 才能显示本地图片，但 TSX 仍不用 `fs/promises`（见 002）。
7. **全文搜索**：计划新增 `article_fts` FTS5 虚表（title / summary / body）+ 触发器，在文章写入/更新/删除时同步；查询用 `MATCH` + `bm25()` 排序，只回查 id 再取文章。中文/长句采用 `tokenize="trigram"` 做子串匹配，需验证 bundled SQLite 版本支持。
8. **导航**：顶层 `TabBar`（阅读 / 订阅 / 设置，星标是阅读页筛选项），全局一个 `NavStack`，切 tab 用 `setRoutes` 回根；route 只带 id/filter，弹层用 `Dialog` / `Sheet` 不进栈；Android 返回先关弹层再 pop（见 003）。
9. **测试**：TSX 测试用 `nsh/test` 的 `network` stub 和 `app.fake("feedlet-store", ...)` 桩原生模块；Rust crate 用 `cargo test` 测建表、去重、事务、迁移和 FTS 同步。`nsh test` 同时跑两者。

## Alternatives & decisions

| 方案 | 结论 | 理由 |
| --- | --- | --- |
| `Storage` 分片 + LRU 正文 | 否 | 5 MB 是总上限；每次淘汰都要重写索引；手机端没有文件兜底 |
| TSX `fs/promises` 写 `${dataDir}` | 否 | iOS/Android 直接抛 `ERR_FEATURE_UNAVAILABLE_ON_PLATFORM` |
| Rust nshm + SQLite（选） | 是 | 官方 `data_dir()` 文档明确以 SQLite 为例并覆盖 iOS/Android；事务、去重、排序、后续 FTS5 都自然 |
| 整应用改纯 Rust | 否 | UI 仍用 TSX 的 signal / `TextView` / `NavStack` 更高效，Rust 只承担数据层 |
| WebView 渲染正文 | 否 | 重、依赖网络与浏览器语义，和简约/离线目标冲突 |
| 先把 HTML 统一转 Markdown | 否 | `TextView` 直接支持 `html` 和 `markdown`，转换只会丢信息 |

## Open questions（待验证）

- `com.effort.feedlet` 是否已在 App Store Connect / Play Console 被占用，尚未实际查重。
- 文章保留策略（按数量、按时间、星标永久保留）尚未定。
- `nsh package --target android` 的正式打包尚未跑（本次只验证了 `nsh run --target android` 的开发宿主）。
- native module 的安全异步封装方式尚未定（见 004 的 panic 记录）。
- OPML 导入 / 导出已明确首版不做，后续再做时再开 amendment。

## Amendments

- Updated 2026-12-07: 归档 app id、刷新、图片、删除源、分页、无障碍、http 等决策 — see [002-scope-decisions.md](002-scope-decisions.md)
- Updated 2026-12-07: 确定导航方案与首版 FTS5 全文检索，OPML 延后，并修正图片所需的 `fs.read` 能力说明 — see [003-navigation-search.md](003-navigation-search.md)
- Updated 2026-12-07: Android 设备 spike 验证 rusqlite、dataDir 与 trigram；修正 Rust 侧 `data_dir()` / `blocking` 的用法 — see [004-android-spike.md](004-android-spike.md)
- Updated 2026-12-07: 数据层完整实现并通过 15 项测试 — see [005-data-layer-implementation.md](005-data-layer-implementation.md)
