# AGENTS.md

## 项目是什么

feedlet 是一个 RSS 阅读器：用户自己添加订阅源 URL，按分类整理，离线阅读，文章正文可能含 Markdown。
界面追求简约，暗黑模式是一等公民（跟随系统 + 手动切换）。

技术栈：Native Shell（[nsh](https://github.com/longbridge/nsh)）的 **mixed 应用**——TSX 负责 UI，自有 Rust nshm 负责 SQLite 持久化。跑在 QuickJS + 原生 Rust 运行时上。
**只发布到 iOS / Android，不做 Web、桌面、TUI 目标**：不需要 Web 兜底，`process.dataDir` 在手机上始终可用。
**没有 React，没有 npm 依赖，没有 `node_modules`**：组件、响应式和工具模块都由 `nsh` 提供。

app id 固定为 `com.effort.feedlet`（iOS bundle id / Android application id 共用）。它决定 `Storage` 与 `dataDir` 的命名空间，上线后不要改。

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
| 热重载开发 | `nsh dev` |
| 手机运行 | `nsh run --target ios` 或 `nsh run --target android` |
| 类型检查 | `nsh check`（TS 检查 + `cargo check`，首次会下载 TypeScript 7） |
| 测试 | `nsh test`（headless 跑所有 `*.test.tsx` + 各 Rust crate 的 `cargo test`） |
| 真机 UI 验证 | `sim-use ui --device <serial>` / `sim-use tap @N --device <serial>`（见「测试」） |
| 构建 | `nsh build` |
| 打包 | `nsh package --target ios\|android` |
| 更新 nshm / Rust nsh-* 依赖 | `nsh update`（升级 nsh CLI 本身用 `nsh upgrade`） |

改完代码至少跑 `nsh check` 和 `nsh test`。

### 热更新（OTA）

- 接入 `nsh/updater`（`src/updater.ts`），托管于 GitHub Releases（`effortcheep/nsh-feedlet`），配置在 `nsh.json` 的 `"updater"`；运行时版本由 `.nsh_version` 钉住供 CI（`.github/workflows/ota.yml`）使用。
- 发 OTA 时在 `nsh.json` 同时递增 `version` 和 `build`（严格递增），推送与 `v<version>` 一致的 tag 触发 GitHub Actions 自动签名、生成增量 `.nshpatch` 并发布 Release。
- `keys/`、`*.secret`、`dist/` 均在 `.gitignore` 中忽略，不要提交私钥。改动 `ext/feedlet-store` 或升级 `nsh` 运行时后仍需重新打包原生壳。

## 目录

```
App.tsx                     入口：mount 与顶层布局，不放业务逻辑
nsh.json                    name / id / version / build、theme、capabilities、dependencies
nsh.lock                    nsh add / upgrade 维护的依赖锁，入库
App.test.tsx                测试（nsh/test）
src/screens/                页面（列表、订阅源管理、文章阅读、设置）
src/components/             可复用 UI
src/store/                  TSX 侧：signal 状态 + 对 Rust store 的薄封装
src/rss/                    feed 抓取与 XML 解析
src/rss/fixtures/           测试用样例 feed
ext/feedlet-store/          自有 Rust nshm：SQLite 持久化
  ├── Cargo.toml            rusqlite 等依赖
  └── src/lib.rs            #[native_module("feedlet-store")] 注册模块
design-feedlet/             独立 git 的 React UI 原型（墨阅）：仅作视觉/交互参考，不参与主 app 构建
.nsh/                       生成物：不要手改（types、out、开发宿主）
```

`.nsh/` 和 `target/` 不入库；`nsh.lock` 入库。`design-feedlet/` 有自己的 `.git`，主仓库 jj 不跟踪。

## nsh 写法约定

- 导入：核心来自 `"nsh"`（`View`、`Text`、`Scroll`、`List`、`signal`、`Storage`…）；基础组件来自 `"nsh/base"`（`NavStack`、`TextView`、`Button`、`Dialog`、`Switch`…）；手机 API 来自 `"nsh/mobile"`；文案来自 `"nsh/i18n"`；数据库调用来自 `"feedlet-store"`。不用 `nsh/desktop`。
- mixed 边界：`#[native_module("feedlet-store")]` 注册模块，`#[module]` 暴露方法，TSX 侧只经一小组窄接口调用（如 `Store.request(route, json)`）。`nsh.json` 里用 `"dependencies": { "feedlet-store": { "path": "ext/feedlet-store" } }`，生成的 `.nsh/types/feedlet-store.d.ts` 不要手改。接口保持小而窄，不要在 TSX 里写 SQL。
- 已验证的坑（2026-12-07 Android spike）：native module 里调 Rust 的 `data_dir()` 会触发 `no reactive runtime`；改由 TSX 读 `process.dataDir` 并作为参数传入。`blocking(...)` 的异步结果再写 signal/resource 也会触发同一 panic，当前 spike 用同步方法；正式异步封装还需再验证。
- 响应式用 `signal` / `computed` / `effect` / `resource` / `context`，**没有 hooks**（不要写 `useState`）。signal 是函数：读 `count()`，写 `count.set(1)` 或 `count.update(n => n + 1)`。
- `View` 相当于 div，`Text` 相当于文本节点；样式用 Tailwind class（nsh 原生解析，无浏览器），复杂样式用 `style`。
- 图标颜色必须写成绑定：`style={{ tintColor: toneColor(...) }}` 里调用读 `colorScheme()` 和 `token()` 的函数，**不要**在组件体里算好颜色再传（组件只运行一次，算好的颜色不会跟随明暗切换）。
- 图标是 lucide 的本地 SVG：`assets/icons/*.svg`（lucide-static，ISC，见 `assets/licenses/ISC-Lucide.txt`），`src/components/Icon` 用静态 import + `<Image tintColor>` 渲染，`tone` 映射到主题 token、渲染时读 `colorScheme()` 跟随明暗。`star-filled.svg` 是唯一的填充变体（`filled` 时使用）。需要新图标就从 lucide-static 取 SVG 放进 `assets/icons/` 并在 `Icon.tsx` 的映射里登记，不要用文字或 emoji 代替。
- 长列表用 `List`：`<List each={items()} keyExtractor={(a) => a.id}>{(item) => ...}</List>`（虚拟化 + 单元格复用），不要在 `Scroll` 里 `map` 几百行。行会被复用，所以 per-row 状态要放在数据里（按 id），不要在行内 `signal`。单篇文章正文这类整页内容用 `Scroll`。
- 正文 HTML 在渲染前要经过 `src/rss/extract.ts` 的 `normalizeCodeBlocks`：Jekyll/Rouge 把代码块写成「行号 + 代码」的两列表格，必须重写成单个 `<pre><code class="language-…">`，否则 `TextView` 会当表格渲染（旧缓存也在渲染时兜底处理）。`TextView` 会按语言自动做语法高亮，不要自己写高亮器。
- 正文里的图片用 `TextView` 的 `onImagePress` 打开全屏查看器：`src/components/ImageViewer`（`imageViewer` signal 在 `src/state.ts`，由 `Main` 在根层渲染；黑底、`contain` 适配、`Scroll` 支持双指缩放、点按或返回关闭）。新增覆盖层一律照这个模式：状态放 `state.ts`、由 `Main` 在根层渲染、`BackHandler` 优先关闭它。
- Markdown 与 HTML 正文都用 `nsh/base` 的 `TextView`：`<TextView markdown={content} onLinkPress={...} />` 或 `<TextView html={content} onLinkPress={...} />`。它内部完成 CommonMark/GitHub 扩展、表格、公式、内嵌 HTML 的原生渲染，自带排版并跟随主题 token；**不要自己写 Markdown 渲染器，也不要把 HTML 转成 Markdown**。渲染前只做清洗：把相对 `href` / `src` 按文章 URL 补成绝对地址，去掉页面导航等杂质；明暗成对图片按 `colorScheme()` 选一张。链接用 `links="open"` 或在 `onLinkPress` 里自己 `openUrl`。
- 从阅读页返回列表时清空 `selectedArticleId`（返回按钮和 Android 返回都要），不要留下持久的选中高亮；点击时要有短暂的高亮反馈：列表行在 `onPressDown` / `onPress` 里写 `pressedArticleId`，`onPressUp` 或短定时器清除，宽屏双栏的持久选中态另算。`TextView` 的 inline `code` **不要加 padding**：换行时会在行尾留下一个空的灰色小块，只保留背景色即可。
- 文章里的 http(s) 链接（正文 link、工具栏外链按钮、「在原站阅读完整页面」）一律在**内置 WebView** 打开：`state.webViewUrl` + `src/components/WebViewer.tsx`，由 `Main` 在根层渲染，`BackHandler` 优先关闭；`nsh.json` 配 `capabilities.webview.hosts: ["*"]`。只有 `mailto:` 才调系统 `openUrl`。`TextView` 用 `links="report"`，别让它自己开外链。
- 布局与导航照 `design-feedlet/` 原型 1:1 还原：**没有 TabBar、没有 NavStack**。一个 `Main` 外壳按宽度渲染三块：`Sidebar`（≥1024pt）、`ArticleList`（宽度 330pt，手机全宽）、`ReaderPane`；手机上是抽屉（272pt）+ 列表/阅读二选一。断点用 `windowSize().width`。弹层（添加订阅、管理订阅源）是绝对定位的卡片覆盖层，不进栈；Android 返回键用 `BackHandler.on("press")` 依次关闭弹层、抽屉、阅读页。
- 组件**只运行一次**：任何跟随状态变化的内容都必须写成在 JSX 里调用函数的表达式（`{visibleArticles().length}`、`class={active() ? … : …}`、`inside={<If when={selectedArticle()}>}`），不要把 signal 读进局部变量再传下去；需要跟着变化的子树用 `<If when={…}>{(value) => …}</If>` 的访问器子节点。
- 已踩过的坑（改 UI 前先看）：
  - `style` 里的 `lineHeight` / `letterSpacing` 是**点值**，不是倍数；要按 `fontSize × 倍数` 算。
  - 一个图标若由多个 SVG 元素组成，必须每个元素单独 `Path2D` 绘制，否则相对路径命令会接在上一段末尾。
  - Android 只为系统 `serif` 家族回退到中文衬线字体；注册的拉丁衬线字体回退到无衬线，所以 `font-serif` 用系统 `serif`。
  - 弹层要留 `pb-[env(keyboard-inset-height)]`；`env()` 不能嵌套在 `calc()` 的另一个 `env()` 里。未知 class 只在构建日志里警告（`nsh check` 不报）。
  - 侧栏、列表这类可长可短的区域用 `Scroll` 包住，横屏或窄高时不会盖住底部操作条。
  - `TextView` 给列表条目文本套了段落边距：`listMarker.marginTop` 要和段落上边距对齐，`listItem` 用负边距抵掉一份段落边距，序号才不会单独占一行。
  - 抓取网页正文要经过 `src/rss/extract.ts` 的评分提取，不能直接把整页 HTML 存进库。
- 平台差异：只用 `platform.os`（`"ios" | "android"`）、`platform.select` 和 `ios={{}}` / `android={{}}`；**不写 `web={{}}` 分支**。安全区用 `safe-area-inset-*` class 或 `safeArea()`。
- 网络：全局 `fetch`（Node 风格的 `Response`）。**没有 `document`、`DOMParser`、`XMLHttpRequest`**：RSS/Atom/RDF 的 XML 必须自己解析（`TextDecoder` + 手写 tokenizer/状态机，或严谨的正则），代码放 `src/rss/`。字段缺失、编码错误、非法日期都不能让整次刷新失败。
- 存储：文章、订阅源、分类、已读/星标全部在 Rust 侧 SQLite；TSX 的 `Storage`（异步、只存字符串、上限 5 MB）只放主题选择等极小的偏好。**不要用 `fs/promises`**：它在 iOS/Android 上抛 `ERR_FEATURE_UNAVAILABLE_ON_PLATFORM`。Rust 侧直接用宿主给的 `data_dir()`（`process.dataDir` 是它的 TSX 视图）。
- `nsh.json`：app id 用 `com.effort.feedlet`；`capabilities.network.hosts` 用 `["*"]`（用户自定义源和正文图片）；外链用 `openUrl.schemes` 放行 `https/http/mailto`。正文图片下载到本地后要展示，需 `capabilities.fs.read: ["${dataDir}"]`，但 **TSX 仍不用 `fs/promises`**（它在 iOS/Android 上不可用）。支持用户填 `http://` 源，Android 配 `android.usesCleartextTraffic: true`。

## 暗黑模式与视觉

- 颜色只用主题 token 类（token 以原型的调色板定义在 `nsh.json` 的 `theme`）：`bg-background`、`text-foreground`、`bg-sidebar`、`bg-selected`、`bg-hover`、`text-body`、`text-muted-foreground`、`text-faint`、`border-border`、`border-hairline`、`bg-primary`、`text-star`、`text-danger`、`bg-chip`、`bg-quote`、`bg-code` 等。需要微调时用 `dark:` 变体，**不硬编码 hex**。
- 字体只有两档，由侧栏底部的 `T` 按钮全局切换并存进 `Storage`（`feedlet.font`）：`system`（系统默认，iOS SF/PingFang、Android Roboto/Noto）与 `mono`（系统等宽）。实现方式是根视图上的 `font-mono` class 绑定，子元素继承；**不要在组件里再单独写 `font-serif` / `font-mono`**（代码块例外，始终等宽）。不随包任何字体文件。
- 异步操作要有可见反馈：耗时动作（刷新、抓取全文、离线缓存、添加订阅、立即更新）在等待期间用 `src/components/Spinner`（`loaderCircle` + `animate-spin`）替换按钮图标并禁用重复点击，文案可改成「正在…/抓取中…」；状态放 `src/state.ts`（如 `cachingArticles`、`fetchingArticleId`），并用 `try/finally` 或 `.finally()` 保证失败也复位。纯本地同步操作不要加假 loading。
- 主题跟随系统：`setColorScheme("system" | "light" | "dark")`，当前值读 `colorScheme()`；用户的选择存进 `Storage`，启动时应用。`TextView` 默认就用主题 token；内联 `<span style="color:...">` 可用 `classes={{ textStyle: "dark:text-foreground" }}` 拉回主题色。
- 简约优先：单列、留白、清晰的字号层级（标题/正文/次要信息）。不加装饰性渐变、重阴影、无意义动画；过渡控制在 200ms 内，优先用 `motion` 预设。
- UI 参考：`design-feedlet/` 是 AI Studio 生成的 React/Web 原型（三栏布局、智能视图、阅读排版等），只借鉴交互与视觉层级，不搬实现；原型到 nsh 的映射与冲突裁决见 `docs-ai/002-design-feedlet-ui-reference/000-plan.md`。

## 数据与离线

SQLite 是唯一数据源（`ext/feedlet-store`），不再做 Storage 分片或 LRU。TSX 内存里仍用这些形状：

```ts
Feed    { id, url, title, siteUrl?, folderId?, lastFetchedAt?, etag?, lastModified?, error? }
Folder  { id, name, order }
Article { id, feedId, guid, title, link, publishedAt, summary, sourceKind, read, starred }
```

建议表结构（正文单独一张表，列表查询不要把几十 KB 正文拖出来）：

```sql
feeds(id TEXT PRIMARY KEY, url, title, site_url, folder_id,
      etag, last_modified, last_fetched_at, error)
folders(id TEXT PRIMARY KEY, name, sort_order)
articles(id TEXT PRIMARY KEY, feed_id, guid, title, link, published_at,
         summary, source_kind, read, starred)
article_bodies(id TEXT PRIMARY KEY, body TEXT)  -- 原始 HTML 或 Markdown，按 source_kind 决定传给 TextView 的 prop
article_fts(...)  -- FTS5 虚表：title / summary / body，由触发器同步，支持中文子串检索
```

- 去重靠稳定 `id`：优先 feed 的 `guid`/`id`，其次 `link`，最后标题 + 日期的 hash。重复刷新不能产生重复文章；用 `INSERT ... ON CONFLICT DO UPDATE`，不要先删后插。
- 条件请求：保存并发送 `If-None-Match` / `If-Modified-Since`，`304` 时保持数据不变。
- 正文抓取：很多 feed（例如 Atom 的 `<content src="..."/>`）只给摘要，正文要按文章链接二次请求。**联网打开文章时自动抓取全文**并写回 `article_bodies`（`ReaderPane` 的 effect + `fetchingArticleId` 防重）；离线或失败时保留摘要并显示错误条，工具栏的「抓取全文」仍可重试。不要让用户先点「离线保存」才看得到全文。
- 刷新时机：启动后刷新一次，之后靠手动下拉刷新；不依赖后台定时刷新（`lifecycle()` 进入 `background` 时暂停工作）。每个 feed 的抓取结果在一个事务里写入，避免并发写脏数据。
- 图片：正文图片由 Rust store 下载到 `${dataDir}`，并把 HTML 中的相对/远程 `src` 改写为绝对本地路径，断网时也能看图。
- 离线：网络失败静默降级到 SQLite 缓存，只在该订阅源上标记 `error`。启动只从本地库 hydrate 订阅源和文章列表，不等网络。
- 删除订阅源：UI 提供选择项，**默认只删订阅源、保留文章**；用户明确选择"同时删除文章"时才删。
- 列表与查询：DB 接口支持按 feed/文件夹/未读过滤、`publishedAt` 排序和 keyset 分页，正文按需从 `article_bodies` 取；不要在 TSX 里 `SELECT *` 全表 `filter`。
- 迁移：首版用 `PRAGMA user_version` 管理 schema 版本。
- 搜索：首版做全文检索，用 FTS5 虚表 + 触发器同步 `articles` / `article_bodies`，按 `bm25()` 排序后只回查 id 再取文章；中文/长句用 `tokenize="trigram"` 支持子串匹配（需 spike 验证 bundled SQLite 版本支持）。OPML 导入/导出首版不做。
- 状态只在 SQLite 里存一份；`Storage` 里的主题偏好不要同步进数据库。

## 测试

- TSX 侧用 `nsh/test`：`const app = await open("./App.tsx", { storage: {...}, network: ... })` 预置偏好、桩掉网络；原生 store 用 `await app.fake("feedlet-store", "request", [route, json])` 桩掉。
- 断言与交互：`app.texts()`、`app.press("text:添加" | "id:add-feed")`、`app.type(...)`、`app.waitFor(...)`；需要精确定位时给视图加 `testID`。
- Rust 侧用 `cargo test` 测 SQLite 建表、增删改查、去重和迁移；`nsh test` 会连同 Rust 测试一起跑。
- 至少覆盖：添加订阅源、解析样例 feed（`src/rss/fixtures/`）、按分类过滤、打开文章、断网时读缓存。

### Android 真机 UI 自动化（sim-use）

Linux 上已装 Android-only 的 `sim-use`（`~/.local/bin/sim-use`），agent skill 在 `~/.agents/skills/sim-use/`，Swift 工具链在 `~/.local/share/swift/swift-6.4.3-RELEASE-ubi10/`（运行时依赖，勿删）。Linux 版没有 iOS / `viewer` / 录屏 / `init`，所有动词都要带 `--device <serial>`。

- 设备：`adb devices` 确认连接并解锁；首次或换设备后 `sim-use android init --device <serial>` 装桥接 APK、开无障碍服务。完整检查用 `python3 ~/.agents/skills/sim-use/scripts/preflight.py --device <serial>`。
- observe → act → verify：`sim-use ui --device <serial>` 读界面树和 `@N` 别名 → `sim-use tap @N --device <serial>` → 再 `sim-use ui` 验证。`@N` 只对最近一次 `ui` 快照有效，中间再调 `ui` 就要重读；稳定选择器用 `#id` / `--label "..."`，坐标是最后手段。
- 常用：`sim-use type "..."`、`sim-use button back`、`sim-use swipe`、`sim-use screenshot`（都加 `--device`）；`--json` 返回统一 envelope，便于断言。
- 定位：用于 `nsh run --target android` 后验证 `com.effort.feedlet` 的真实界面流程；不替代 `nsh test`，headless 单测仍先跑。
- 重建工具（一般不需要）：源码 `~/.local/src/sim-use/`；Gradle/Swift 下载需代理，`scripts/install-linux.sh --skip-bridge` 配 `SWIFT_TOOLCHAIN` 和 `PREFIX=~/.local`。

## 禁止事项

- 不引入 React / React DOM，也不用依赖浏览器 API 的 npm 包。
- 不把项目做成 Web / 桌面目标，不写 `web={{}}`、`nsh/desktop` 或 Web 兜底存储。
- 不用 TSX 的 `fs/promises`，不按 5 MB 限额设计文章缓存，不在两端重复存同一份状态。
- 不依赖后台刷新，不在离线时做重试风暴；删除订阅源不默认删文章。
- 不手改 `.nsh/` 下的文件，不改 `tsconfig.json` 的 `extends`，不在 TSX 里写 SQL。
- 不在 `App.tsx` 里堆业务逻辑；不在渲染函数里直接发请求（用 `resource` 或显式 `effect`）。
- 不提交密钥、token、个人订阅源列表。
- 不为了"更好看"引入与简约风格冲突的装饰元素。

## 参考资料

- 文档：https://nsh.dev/docs ｜ 中文：https://nsh.dev/zh-CN/docs
- 全站索引（给 agent 用）：https://nsh.dev/llms.txt
- mixed 与 nshm：https://nsh.dev/docs/nshm.md ｜ Rust：https://nsh.dev/docs/rust.md
- 数据目录与 SQLite 的说明：https://nsh.dev/docs/device-and-environment.md#the-apps-data-directory
- TextView：https://nsh.dev/elements/text-view.md
- 组件：https://nsh.dev/elements ｜ API：https://nsh.dev/modules
- 类型以 `.nsh/types/nsh/*.d.ts` 和生成的 `.nsh/types/feedlet-store.d.ts` 为准；文档与类型不一致时信类型。
