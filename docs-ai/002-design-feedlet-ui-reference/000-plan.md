# 002 — 墨阅 UI 原型与 nsh 端设计映射: Plan

| | |
| --- | --- |
| **Status** | Implemented（原型 + nsh 手机端 UI 均已落地） |
| **Anchor date** | 2026-12-07 |
| **Primary PRs** | 无（主仓库用 jj；原型在 `design-feedlet/` 独立 git，最新提交 `25ad5bc`） |
| **Related** | [001-mobile-sqlite-store](../001-mobile-sqlite-store/000-plan.md)，`AGENTS.md` |

## Background

主仓库的 nsh app 仍是脚手架（`App.tsx` 与 `App.test.tsx` 只测计数器点击），而 001 已经把数据层目标定为 Rust SQLite + `TextView` + 手机端 TabBar 导航。`<cwd>` 下另有 `design-feedlet/`：一个 AI Studio 生成的 React + Vite + Express Web 原型，产品名"墨阅"，有独立的 `.git`，主仓库的 jj 看不到它（`jj file list` 无该目录），两边没有共享代码或数据文件。

原型的价值在于已经把产品的视觉和交互想清楚了：三栏阅读器、智能视图、分类管理、阅读排版气泡、离线横幅等。但它是浏览器实现，不能发布到 iOS/Android，也不能直接搬进 nsh。本条记录回答两个问题：原型里哪些设计决策要带到移动端，哪些明确不带。

## Goals

- 归档原型中已经成型的 UI 结构与视觉系统，作为 nsh 端实现页面时的参考清单。
- 给出"原型 → nsh 组件/能力"的映射，避免实现时重复发明交互。
- 对原型与主项目既定架构冲突的地方逐条裁决，防止照抄 Web 方案。
- 明确原型的定位：产品与视觉参考，不是可移植代码，也不改变"只发 iOS/Android"的目标。

### Non-goals

- 不把 `design-feedlet/` 纳入主仓库构建，不引入 React、npm 依赖或 Web 兜底。
- 不给原型新增功能；本条只记录 2026-12-07 的既有实现。
- 不重新讨论 001 已定的存储、正文渲染和导航方案；本条只处理 UI 层的衔接。

## Design / Approach

1. **原型形态**：`design-feedlet/` 独立 git（提交 `1328fee` 初始 README，`25ad5bc` 一次性铺开整个 app）；入口 `design-feedlet/src/App.tsx`，Vite + React 19 + Tailwind v4，`design-feedlet/server.ts` 用 Express 提供 `/api/feed`、`/api/article-content` 代理，`design-feedlet/server/feedService.ts` 负责抓取、解析、清洗和正文提取。`design-feedlet/metadata.json` 与 `.env.example` 保留 AI Studio 痕迹；源码里没有实际 Gemini 调用。

2. **UI 结构**（均位于 `design-feedlet/src/`）：

   | 区域 | 文件 | 已实现的交互 |
   | --- | --- | --- |
   | 三栏骨架 | `App.tsx` | 侧栏 248px、列表 330/368px、阅读器自适应；窄屏抽屉 `mobileSidebarOpen` 与列表/阅读切换 `mobileShowReader` |
   | 侧栏 | `components/Sidebar.tsx` | 智能视图 `all/unread/starred/offline`、分类折叠/新建/重命名/删除确认、未读计数、明暗切换 |
   | 列表 | `components/ArticleList.tsx` | 搜索、三档 quickFilter、刷新/全部已读/批量离线、离线横幅、骨架屏与空态 |
   | 阅读器 | `components/ReaderPane.tsx` | 滚动进度条、已读/星标/离线状态、抓取全文、字体/字号气泡、上下篇、专注模式、外链白名单 `getSafeExternalLink` |
   | 弹层 | `components/AddFeedModal.tsx`、`components/ManageFeedModal.tsx` | 订阅 URL + 分类；重命名、换分类、更新、缓存、退订 |
   | 正文 | `components/MarkdownContent.tsx` | `react-markdown` + `remark-gfm`，代码块复制、图片失败兜底、URL 白名单 |
   | 其他 | `App.tsx` | 快捷键 `j/k/s/o/m/f`、3.2 秒 toast |

3. **视觉系统**：`design-feedlet/src/index.css` 用 Tailwind v4 `@theme` 定义 sans/serif/mono 字体族（Plus Jakarta Sans、Noto SC、Source Serif 4、JetBrains Mono），`@custom-variant dark` 由 `documentElement.classList.toggle('dark')` 驱动；`.reader-prose` 定义 1.85 行高、`text-wrap: balance` 标题、blockquote/表格/代码块排版。色板为纸白 `#FAF9F6` / 暗底 `#111214`、强调蓝 `#0F4C81` / `#7AB3E6`、星标 `#D97706`；正文宽 `max-w-[68ch]`。动效克制（颜色过渡、旋转/脉冲、进度条 `scaleX`），与"简约优先"目标一致。

4. **原型数据层**：`design-feedlet/src/types/rss.ts` 定义 `Category` / `Feed` / `Article`（含 `isRead`、`isStarred`、`isOfflineSaved`、`fullTextFetched`）与 `ActiveNavigation` 判别联合；`design-feedlet/src/lib/storage.ts` 用 IndexedDB 整包快照 + localStorage 兜底和偏好存储，`mergeFeedArticles` 按 `(feedId, guid)` 去重；`design-feedlet/src/lib/seedData.ts` 提供 3 分类、3 源和 2 篇长 Markdown 示例。`server/feedService.ts` 的 SSRF 防护（内网/DNS 校验、最多 4 次跳转、5 MB、12 秒）、RSS2/RDF/Atom/JSON Feed 解析、HTML 清洗 + Turndown 转 Markdown、`<article>/<main>/<body>` 粗提取，是抓取层的参考思路。

5. **映射到 nsh**（001 的既定方案优先）：

   | 原型 | nsh 端对应 |
   | --- | --- |
   | 三栏桌面布局 | 手机单列：`TabBar`（阅读 / 订阅 / 设置）+ 全局 `NavStack`（见 [001.003](../001-mobile-sqlite-store/003-navigation-search.md)） |
   | 智能视图 `all/unread/starred/offline` | 阅读页筛选项 + `listFilter`；星标不占 tab |
   | `Category` | 数据层用 `Folder`，UI 文案可沿用"分类" |
   | 列表 | `List` 虚拟化，不在 `Scroll` 里 `map`；阅读进度等单行状态放数据里 |
   | `MarkdownContent` | `nsh/base` 的 `TextView`，按 `source_kind` 传 `markdown` 或 `html` |
   | 手动 `isOfflineSaved` | SQLite 本身离线可用；只保留 `read` / `starred` 状态 |
   | 明暗二态切换 | `setColorScheme("system" \| "light" \| "dark")`，选择存 `Storage` |
   | `AddFeedModal` / `ManageFeedModal` | `Dialog` / `Sheet`，不进导航栈；Android 返回先关弹层 |
   | 纯前端搜索 / 服务端解析 | SQLite FTS5（见 [001.003](../001-mobile-sqlite-store/003-navigation-search.md)）；抓取在 Rust/TSX 侧用 `fetch` + 手写 XML 解析，无 Express 代理 |
   | 桌面快捷键 | 手机端不做；删除/星标等入口放进页面按钮或菜单 |

6. **取舍原则**：原型的文案层级、留白、阅读排版和问题拆解（全文抓取、去重、SSRF 防护、空态）值得借鉴；技术栈和"浏览器存储 / 服务端代理 / 强制 Markdown"三件事不借鉴。`AGENTS.md` 与 001 的记录在冲突时优先。

## Alternatives & decisions

| 议题 | 原型做法 | 主项目决策 | 结论 |
| --- | --- | --- | --- |
| 退订订阅源 | `handleDeleteFeed` 级联删除该源全部文章 | 默认只删源、保留文章，用户明确选择才删（见 [001.002](../001-mobile-sqlite-store/002-scope-decisions.md)） | 以主项目为准 |
| 正文格式 | `stripDangerousHtml` + Turndown 统一转 Markdown | 原文（HTML/Markdown）直接交给 `TextView` | 以主项目为准 |
| 数据存储 | IndexedDB 整包快照 + localStorage 兜底 | SQLite 唯一数据源，不用 Storage 分片或 5 MB 预算 | 以主项目为准 |
| 离线语义 | 手动标记 `isOfflineSaved` | 全部文章落本地库，离线静默降级 | 以主项目为准 |
| 主题 | `ThemeMode = 'light' \| 'dark'`，初次跟随系统偏好 | `system \| light \| dark`，持续跟随系统 + 手动覆盖 | 以主项目为准 |
| 技术栈 | React / Vite / Express / npm | nsh TSX + Rust nshm，无 React、无 npm | 原型仅作参考 |
| 分类命名 | `Category` | `Folder` | 数据层用 Folder，UI 文案可沿用"分类" |

## Open questions

- 三栏中的智能视图、阅读进度条、字体气泡、专注模式是否原样进首版手机 UI（屏幕空间有限），待排期决定。
- 原型用 Google Fonts 与硬编码 hex；nsh 端须换成 `nsh.json` theme token 与系统字体，具体映射留给 UI 实现。
- `getSafeExternalLink` / `isSafeUrl` 的白名单思路可借鉴，需与 `nsh.json` 的 `openUrl.schemes` 核对后再用。
- `design-feedlet/` 是独立 git 仓库，主仓库 jj 不跟踪；是否长期保留、是否随主项目演进同步尚未决定。

## Amendments

- Updated 2026-12-07: nsh 手机端 UI 按本映射实现，19 项测试通过 — see [002-ui-implementation.md](002-ui-implementation.md)
- Updated 2026-12-07: 用户要求 1:1 还原，改为原型的三块响应式布局（去掉 TabBar/NavStack），图标用 lucide 路径 + Canvas 复刻，打包原型字体，重做主题 token — see [003-ui-fidelity.md](003-ui-fidelity.md)
- Updated 2026-12-08: 图标改为本地 lucide SVG + `Image` tint，字体改回系统字体，异步操作补 Spinner/禁用 — see [004-icons-fonts-loading.md](004-icons-fonts-loading.md)
- Updated 2026-12-08: 文章图片支持点按全屏查看（黑底、可缩放、点按/返回关闭） — see [005-image-viewer.md](005-image-viewer.md)
- Updated 2026-12-08: 联网打开文章自动抓全文；http(s) 链接改内置 WebView — see [006-auto-fulltext-webview.md](006-auto-fulltext-webview.md)
- Updated 2026-12-08: 阅读进度按文章持久化并恢复，进度条移到工具栏下方 — see [007-reading-progress.md](007-reading-progress.md)
