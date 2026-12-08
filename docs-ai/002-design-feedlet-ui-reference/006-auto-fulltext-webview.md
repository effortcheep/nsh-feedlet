# 002.006 — 打开即取全文 + 内置 WebView

## Context

用户反馈两点：必须点「离线保存」/「抓取全文」才看得到完整正文，正常联网打开应该直接显示全文；文章里的外链不应跳系统浏览器，要在 app 内打开。

## Change

| 项 | 实现 |
| --- | --- |
| 全文自动获取 | `ReaderPane` 新增 effect：打开文章时若没有 body、在线、且有可用 http(s) 链接，就自动 `fetchFullText` 并写回本地。`autoFetched` 防重，`fetchingArticleId` 防并发；离线/失败保留摘要并显示错误条，手动按钮可重试。加载期间正文区显示 Spinner +「正在获取完整正文…」 |
| 内置浏览器 | 新增 `webViewUrl` signal 与 `src/components/WebViewer.tsx`：工具栏（关闭、标题、URL、前进/后退/刷新）+ `WebView`（`incognito`、`onNavigationStateChange`、`onError`），由 `Main` 在根层渲染，`BackHandler` 优先关闭 |
| 链接分流 | `TextView` 改 `links="report"`；`onLinkPress` 和阅读页两个外链入口走 `safeWebUrl`：http(s) 写入 `webViewUrl`，只有 `mailto:` 仍用 `openUrl` |
| 能力 | `nsh.json` 增加 `capabilities.webview.hosts: ["*"]`，允许任意用户文章的网址 |

## Refs

jj working copy（接在 committed `xxvrvuyw` 之后），无 GitHub PR。关键文件：`src/components/ReaderPane.tsx`、`src/components/WebViewer.tsx`、`src/state.ts`、`src/screens/Main.tsx`、`src/text.ts`、`nsh.json`、`App.test.tsx`。

## Current state（2026-12-08）

`nsh check` 通过；`nsh test` 22/22 通过，新增「联网打开文章自动抓取全文」的用例（network stub 返回 HTML，断言全文写入后可见）。真机联调待做：设备重新连接后 serial 变化且 sim-use 的 bridge 安装确认被系统拒绝（`INSTALL_FAILED_ABORTED`），需要用户在设备上允许后才能截屏验证内置 WebView。

## Open questions

- WebView 的安全策略目前是 `hosts: ["*"]`（和用户的任意订阅源一致），是否需要按域名白名单收紧待定。
- 内置 WebView 的下载、登录态与共享 Cookie 暂未处理（`incognito`）。
