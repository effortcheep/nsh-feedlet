# AGENTS.md

## 项目是什么

feedlet 是一个 RSS 阅读器：用户自己添加订阅源 URL，按分类整理，离线阅读，文章正文可能含 Markdown。
界面追求简约，暗黑模式是一等公民（跟随系统 + 手动切换）。

技术栈：Native Shell（[nsh](https://github.com/longbridge/nsh)）的 TSX 应用，跑在 QuickJS + 原生 Rust 运行时上。
**没有 React，没有 npm 依赖，没有 `node_modules`**：组件、响应式和工具模块都由 `nsh` 提供。

## 版本控制：jj

用 jj（Jujutsu），git 只作为远端桥接。**本地不要用 git 的 add / stash / commit / branch**。

- 看状态与历史：`jj st`、`jj diff`、`jj log`
- 描述当前改动：`jj describe -m "feat(feed): ..."`
- 开始下一步：`jj new`（工作副本本身就是一次 change，不需要 add）
- 丢弃 / 回到某个 change：`jj abandon`、`jj edit <change>`
- 推送：`jj bookmark create <name> -r @` 然后 `jj git push`
- 任何操作搞砸了：`jj undo`

提交信息：`<type>(<scope>): <msg>`，例 `feat(reader): cache article markdown`。
常用 scope：`feed`、`reader`、`store`、`offline`、`ui`。

## 命令

| 目的 | 命令 |
|---|---|
| 热重载开发 | `nsh dev`；换平台用 `nsh run --target web\|android\|ios\|gpui\|tui` |
| 类型检查 | `nsh check`（首次会下载 TypeScript 7） |
| 测试 | `nsh test`（headless，跑所有 `*.test.tsx`） |
| 构建字节码 | `nsh build` |
| 打包 | `nsh package --target <target>` |

改完代码至少跑 `nsh check` 和 `nsh test`。

## 目录

```
App.tsx          入口：mount 与顶层布局，不放业务逻辑
nsh.json         name / id / version / build、tailwind 主题、capabilities
App.test.tsx     测试（nsh/test）
src/screens/     页面（列表、订阅源管理、文章阅读、设置）
src/components/  可复用 UI
src/store/       signal 状态、持久化、分类
src/rss/         feed 抓取与 XML 解析
.nsh/            生成物：不要手改（types、out、开发宿主）
```

`.nsh/` 和 `target/` 不入库。

## nsh 写法约定

- 导入：核心来自 `"nsh"`（`View`、`Text`、`Scroll`、`List`、`signal`、`Storage`…）；基础组件来自 `"nsh/base"`（`NavStack`、`TextView`、`Button`、`Dialog`、`Switch`…）；平台专属 API 来自 `"nsh/mobile"` / `"nsh/desktop"`；文案来自 `"nsh/i18n"`。
- 响应式用 `signal` / `computed` / `effect` / `resource` / `context`，**没有 hooks**（不要写 `useState`）。signal 是函数：读 `count()`，写 `count.set(1)` 或 `count.update(n => n + 1)`。
- `View` 相当于 div，`Text` 相当于文本节点；样式用 Tailwind class（nsh 原生解析，无浏览器），复杂样式用 `style`。
- 长列表用 `List`：`<List each={items()} keyExtractor={(a) => a.id}>{(item) => ...}</List>`（虚拟化 + 单元格复用），不要在 `Scroll` 里 `map` 几百行。行会被复用，所以 per-row 状态要放在数据里（按 id），不要在行内 `signal`。单篇文章正文这类整页内容用 `Scroll`。
- Markdown 正文用 `nsh/base` 的 `TextView`：`<TextView markdown={content} onLinkPress={...} />`，自带排版并跟随主题。不要自己写 Markdown 渲染器。
- 导航用 `createNavStack` + `NavStack` + `NavPage`（`nsh/base`）。没有路由库：栈的 routes 数组就是状态。
- 平台差异：`platform.os`、`platform.select`，或 `ios={{}}` / `android={{}}` / `web={{}}`；安全区用 `safe-area-inset-*` class 或 `safeArea()`。
- 网络：全局 `fetch`（Node 风格的 `Response`）。**没有 `document`、`DOMParser`、`XMLHttpRequest`**：RSS/Atom 的 XML 必须自己解析（`TextDecoder` + 手写 tokenizer/状态机，或严谨的正则），代码放 `src/rss/`。
- 存储：`Storage.getItem/setItem`（异步、只存字符串、整个应用上限 5 MB）放配置与索引；文章正文等大内容用 `fs/promises` 写到 `${dataDir}`（单文件 ≤ 8 MB），`nsh.json` 里需要 `capabilities.fs` 授权。
- 抓取请求受 `nsh.json` 的 `capabilities` 约束：订阅源是用户自己填的任意 URL，因此 `network.hosts` 用 `["*"]`，不要写死白名单。

## 暗黑模式与视觉

- 颜色只用主题 token 类：`bg-background`、`text-foreground`、`bg-card`、`text-muted-foreground`、`border-border`、`bg-primary`、`text-primary-foreground` 等（token 定义在 `nsh.json` 的 `theme`）。需要微调用 `dark:` 变体，**不硬编码 hex**。
- 主题跟随系统：`setColorScheme("system" | "light" | "dark")`，当前值读 `colorScheme()`；用户的选择存进 `Storage`，启动时应用。
- 简约优先：单列、留白、清晰的字号层级（标题/正文/次要信息）。不加装饰性渐变、重阴影、无意义动画；过渡控制在 200ms 内，优先用 `motion` 预设。

## 数据与离线

建议的数据形状（放在 `src/store/`）：

```ts
Feed    { id, url, title, siteUrl?, folderId?, lastFetchedAt?, etag?, lastModified?, error? }
Folder  { id, name, order }
Article { id, feedId, guid, title, link, publishedAt, summary, content?, read, starred }
```

- 去重靠稳定 `id`：优先 feed 的 `guid`/`id`，其次 `link`，最后标题 + 日期的 hash。重复刷新不能产生重复文章。
- 条件请求：保存并发送 `If-None-Match` / `If-Modified-Since`，`304` 时保持数据不变。
- 离线：抓取时把正文落盘，阅读页优先读本地；网络失败静默降级到缓存，只在该订阅源上标记错误，不弹全局报错。
- `Storage` 只有 5 MB：条目按 key 分片（如 `articles:<feedId>:<page>`），不要用一个键存全部文章。
- 解析要容错：RSS 2.0 / Atom / RDF 都可能遇到，字段缺失、编码错误、非法日期都不能让整次刷新失败。
- 启动即可用：首帧必须能只靠本地数据渲染出订阅源和文章列表。

## 测试

- 用 `nsh/test`：`const app = await open("./App.tsx", { storage: {...}, network: ... })` 预置存储、桩掉网络。
- 断言与交互：`app.texts()`、`app.press("text:添加" | "id:add-feed")`、`app.type(...)`、`app.waitFor(...)`；需要精确定位时给视图加 `testID`。
- 至少覆盖：添加订阅源、解析样例 feed（放 `src/rss/fixtures/`）、按分类过滤、打开文章、断网时读缓存。

## 禁止事项

- 不引入 React / React DOM，也不用依赖浏览器 API 的 npm 包。
- 不手改 `.nsh/` 下的文件，不改 `tsconfig.json` 的 `extends`。
- 不在 `App.tsx` 里堆业务逻辑；不在渲染函数里直接发请求（用 `resource` 或显式 `effect`）。
- 不提交密钥、token、个人订阅源列表。
- 不为了"更好看"引入与简约风格冲突的装饰元素。

## 参考资料

- 文档：https://nsh.dev/docs ｜ 中文：https://nsh.dev/zh-CN/docs
- 全站索引（给 agent 用）：https://nsh.dev/llms.txt
- 组件：https://nsh.dev/elements ｜ API：https://nsh.dev/modules
- 类型以 `.nsh/types/nsh/*.d.ts` 为准；文档与类型不一致时信类型。
