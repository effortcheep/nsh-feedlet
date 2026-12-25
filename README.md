# feedlet

一个为手机设计的极简 RSS 阅读器：自己添加订阅源、按分类整理、离线阅读。界面克制，暗黑模式是一等公民（跟随系统，也可手动切换）。

> 开发中。只发布 iOS / Android，不做 Web、桌面或 TUI 目标。

## 功能

- **订阅源与分类**：添加、编辑、删除订阅源；自定义分类并分组展示；未读计数。
- **视图与过滤**：全部 / 未读 / 星标 / 离线，按订阅源或分类过滤，支持搜索。
- **全文检索**：SQLite FTS5（trigram）检索标题、摘要与正文，支持中文子串。
- **自动全文**：feed 只提供摘要时，联网打开文章会自动抓取原文正文；离线或失败时保留摘要，工具栏可重试。
- **离线阅读**：SQLite 是唯一数据源，启动只从本地库 hydrate；正文图片缓存到数据目录，断网也能看图。
- **阅读体验**：`TextView` 原生渲染 HTML / Markdown、表格与代码高亮；图片点按全屏查看；按文章保存滚动位置与进度，重新打开自动恢复。
- **内置浏览器**：正文和工具栏里的 http(s) 链接在应用内 WebView 打开，只有 `mailto:` 交给系统。
- **外观**：明暗主题、正文两档字体（system / mono）与字号切换，偏好持久化。
- **热更新（OTA）**：接入 `nsh/updater`，联网自动检查并静默下载签名更新包（含增量补丁），下次冷启动生效，崩溃自动回滚。

## 技术栈

feedlet 是 [nsh](https://nsh.dev) 的 **mixed 应用**：

- **UI**：TSX，跑在 QuickJS 上；组件、响应式与基础控件由 nsh 提供，没有 React、没有 npm 依赖、没有 `node_modules`。
- **数据**：自有的 Rust nshm `feedlet-store`（`ext/feedlet-store`），用 rusqlite 管理 SQLite 建表、迁移、去重、分页与 FTS5。
- **连接方式**：TSX 侧只通过一小组窄接口（`Store.request(route, json)`）调用 Rust，不在 TSX 里写 SQL。

## 开发

需要先安装 [nsh](https://nsh.dev/docs)。

| 目的 | 命令 |
| --- | --- |
| 热重载开发 | `nsh dev` |
| 手机运行 | `nsh run --target ios` / `nsh run --target android` |
| 类型检查 | `nsh check` |
| 测试 | `nsh test` |
| 构建 | `nsh build` |
| 打包 | `nsh package --target ios\|android` |
| 升级 nshm / crate 依赖 | `nsh update` |

改完代码至少跑 `nsh check` 和 `nsh test`。

## 热更新（OTA）

本项目已接入 `nsh/updater`（托管源为 GitHub Releases `effortcheep/nsh-feedlet`，由 [`.github/workflows/ota.yml`](.github/workflows/ota.yml) 自动发布）。

1. **底座壳前提**：手机上需先安装一版包含 `nsh.json` `"updater"` 配置的原生包（`nsh package --target ios|android`）。后续纯 TSX 改动无需重新打包安装。
2. **发布热更新**：
   - 在 `nsh.json` 中同时递增 `version`（semver）与 `build`（严格递增整数）并提交推送到 `main`。
   - 打与 `version` 一致的 tag 并推送（例如 `v1.0.1`），GitHub Actions 会自动构建签名 `.nshpkg`、基于上一版生成增量 `.nshpatch`、验签并创建 GitHub Release。
   - 手机端启动联网后会自动检查并后台静默下载，**下次冷启动自动生效**；也可在侧栏底部点击版本号行手动检查。
3. **何时仍需重新打包原生壳**：改动 `ext/feedlet-store` 的 Rust 代码、升级 `.nsh_version` 中的 `nsh` 运行时版本、或修改 `nsh.json` 的 `capabilities` / 图标 / `updater` 配置时。
4. **密钥管理**：`keys/` 已在 `.gitignore` 中忽略，严禁提交 `*.secret`；`keys/root.secret` 请离线妥善备份，`keys/release.cert` 默认有效期 365 天，到期前需重新 `nsh certify` 并更新仓库 secret `NSH_RELEASE_CERT`。

## 目录

```
App.tsx                 入口：初始化 store 并 mount
nsh.json                app id / 版本 / 主题 token / capabilities / updater / 依赖
.nsh_version            CI 钉住的 nsh 运行时版本
src/screens/            页面外壳（Main）
src/components/         列表、阅读器、侧栏、弹层、WebView、图片查看器
src/store/              TSX 侧 store 封装与内存实现（测试用）
src/rss/                feed 抓取、XML 解析、正文提取
src/state.ts            signal 状态
src/data.ts             store 之上的派生视图
src/sync.ts             刷新与正文抓取流程
src/updater.ts          OTA 热更新与原生壳更新检查流程
ext/feedlet-store/      Rust nshm：SQLite 持久化
.github/workflows/      GitHub Actions（ota.yml 自动构建签名并发布 Release）
docs-ai/                产品与架构决策记录
assets/icons/           lucide 图标（ISC）
```

`.nsh/`、`target/` 是生成物，不要手改；`nsh.lock` 入库。

## 数据与离线

- 订阅源、分类、文章、正文、已读/星标、阅读进度都在 Rust 侧 SQLite；`Storage` 只存主题、字体等极小偏好。
- 文章按稳定 `id`（guid → link → 标题+日期 hash）去重，刷新用 `INSERT ... ON CONFLICT DO UPDATE`，不会产生重复条目。
- 条件请求携带 `If-None-Match` / `If-Modified-Since`，`304` 时保持数据不变。
- 刷新是显式的：启动后一次，之后靠手动；不依赖后台定时任务。
- 删除订阅源默认保留文章，用户明确选择时才一并删除。

## 测试

- TSX 侧用 `nsh/test` 跑 headless 测试，可预置 `Storage`、桩掉网络与 Rust store。
- Rust 侧用 `cargo test` 覆盖建表、迁移、去重、分页与 FTS；`nsh test` 会一起跑。
- 覆盖：添加订阅源、解析样例 feed、分类过滤、打开文章、自动全文、离线读缓存、阅读进度、OTA 更新流程。

## 文档

- 开发约定与踩坑记录：[`AGENTS.md`](AGENTS.md)
- 设计与架构决策：[`docs-ai/`](docs-ai/README.md)
- nsh 文档：<https://nsh.dev/docs>（[中文](https://nsh.dev/zh-CN/docs)）
