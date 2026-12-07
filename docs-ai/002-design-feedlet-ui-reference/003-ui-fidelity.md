# 002.003 — 原型 1:1 还原：布局、图标、字体与主题

## Context

002 的首版 nsh UI 是"手机化重设计"（TabBar + NavStack + 三页 + 主题 token 改名），与 `design-feedlet/` 原型的视觉差距明显。用户对照原型要求 **1:1 还原**，包括图标。本条记录这次改写的决策与实现。

## Change

| 方面 | 决策与实现 |
| --- | --- |
| 布局 | 放弃 TabBar/NavStack，照原型做三块响应式布局：`Sidebar`（≥1024pt）、`ArticleList`（330pt，手机全宽）、`ReaderPane`；手机 = 抽屉（272pt）+ 列表/阅读二选一；断点用 `windowSize().width`。见 `src/screens/Main.tsx` |
| 图标 | lucide-static v1.88.0 的 SVG 路径数据转成 `src/components/iconPaths.ts`；`src/components/Icon.tsx` 用 `Canvas` + `new Path2D(d)`，按 24×24 网格、`strokeWidth 2`、圆头圆角绘制，颜色读主题 token 与 `colorScheme()`，所以图标形状与原型完全一致且跟随暗黑模式 |
| 字体 | 打包 Plus Jakarta Sans（400/500/600）、Source Serif 4（400/600）、JetBrains Mono（400）的 Latin 子集 woff2（约 100 KB），OFL 许可放 `assets/licenses/`；`src/fonts.ts` 副作用导入注册，`nsh.json` 的 `tailwind.fontFamily` 与 `theme` 的 `font-sans/serif/mono` 指向它们；中文回退系统字体 |
| 主题 | `nsh.json` 的 `theme.cssVars` 用原型的调色板：`#FAF9F6`/`#111214` 画布、`#F3F1EC`/`#16171A` 侧栏、`#E6E3DC`/`#24262B` 描边、`#ECEAE4` 行分隔、`#0F4C81`/`#7AB3E6` 强调、`#D97706` 星标、`#EFECE5` 选中、`#EAE7DF` 悬停、`#F0EDE6` chip、`#F3F1EC` 引用、`#EFEDE8` 代码、`#27272A`/`#DCDBD6` 正文，另有 `body`/`faint`/`field`/`field-border`/`danger` 等自定义 token；代码里只用 token 类 |
| 排版 | `src/components/readerProse.ts` 把原型的 `.reader-prose`（1.85 行高、h1 1.75em、h2 1.375em 带下边框、引用块、代码块 13.44px、表格）按 em 换算出 `TextView` 的 `classes`/`styles`；字号小/标准/大 = 15/16.5/18.5px |
| 组件 | `Sidebar`（智能视图、分类折叠/新建/重命名/删除、源管理、添加订阅、明暗切换）、`ArticleList`（搜索、三段筛选、离线横幅、刷新/全部已读/离线缓存）、`ReaderPane`（进度条、已读/星标/离线/抓取全文、排版气泡、上下篇、原文链接）、`AddFeedDialog`、`ManageFeedDialog`、`CategoryPicker`、`Toast`，均照原型结构与尺寸 |
| 数据层增量 | 文章查询返回 `hasBody`（等价原型的"已离线保存"）；新增 `articles.saveBody` / `articles.dropBody` 路由，阅读页可只缓存/移除正文而不动文章 |
| 交互修正 | 原型依赖 `group-hover` 才出现的分类/订阅源管理按钮，在触屏上改为"选中该项时显示"，其余状态视觉不变；toast 设 `pointerEvents: none`，不挡住底部按钮（原型里 toast 会挡） |

## Refs

jj working copy，接在 `xxvrvuyw` 之后；无 GitHub PR。主要新文件：`src/screens/Main.tsx`、`src/components/{Sidebar,ArticleList,ReaderPane,AddFeedDialog,ManageFeedDialog,CategoryPicker,Icon,iconPaths,readerProse}.tsx`、`src/{data,state,text,sync,fonts}.ts`、`assets/fonts/*`；`AGENTS.md` 导航/图标/字体/配色段落已同步。

## Current state（2026-12-07）

`nsh check` 通过，`nsh test` 19/19 通过（含新增的筛选、离线阅读、添加订阅、退订保留文章、搜索与主题持久化用例）。旧的首版 UI（`Root/ReadScreen/ArticleScreen/FeedsScreen/SettingsScreen`）已删除。

## Device verification（2026-12-07，V2301A / 1260×2800 @3.5x）

用 `sim-use` 在真机逐屏比对原型（原型用 playwright + chromium 在 360×800 截图作为基准），发现并修复：

| 问题 | 原因 | 修复 |
| --- | --- | --- |
| 关闭按钮渲染成一条斜线 | 一个图标由多个 SVG 元素组成时，相对路径命令（`m6 6 12 12`）接在上一段末尾 | 每个元素单独一条路径、各自 `Path2D` 绘制（`iconPaths.ts` 存数组） |
| 正文行距压成一条黑块 | nsh 的 `lineHeight` / `letterSpacing` 是**点值**，不是倍数 | 按 `fontSize × 倍数` 计算（`readerProse.ts`） |
| 中文标题不是衬线 | Android 只为系统 `serif` 家族回退到 NotoSerifCJK，注册的拉丁衬线字体回退到无衬线 | 主题 `font-serif` 改为系统 `serif`（拉丁随之用 Noto Serif，中文正确） |
| 弹层被键盘挡住 | 未处理键盘安全区；`env(...)` 不能嵌套在 `calc` 里的另一个 `env(...)` | `pb-[env(keyboard-inset-height)]`（单独的 env），构建期会警告未知 class |
| 抽屉在横屏时内容被底部按钮盖住 | 侧栏主体不可滚动 | 侧栏主体改为 `Scroll` |
| 抓取全文抓到整页导航 | `fetchArticle` 直接返回整页 HTML | 新增 `src/rss/extract.ts`：按段落密度/链接密度评分选正文容器，去掉站点导航与页面自己的 h1，链接图片转绝对地址；配套 `extract.test.tsx` |
| 列表序号单独占一行 | TextView 给条目文本套了段落上下边距，标记对齐行首 | `listMarker.marginTop = 段落上边距`，`listItem` 用负边距抵掉一份段落边距，恢复原型的 0.4em 行距 |
| 明暗成对图片同时显示 | 原型用 CSS 隐藏其中一个变体 | 渲染时按 `colorScheme()` 过滤掉另一个 `class` 的 `<img>` |
| 把 JS 当图片缓存 | `cacheArticleImages` 扫描任意 `src=` | 只处理 `<img>`，并跳过非 `image/*` 响应 |
| 抽屉顶部露出黑边、内容压到状态栏 | 安全区加在覆盖层外面，背景没铺到屏幕顶 | 根视图不再统一加内边距，改为每个面板自己加：背景铺满，`pt-[calc(env(safe-area-inset-top)+…)]` / `pb-[calc(env(safe-area-inset-bottom)+…)]` 只作用在内容上 |
| 排版浮窗点不出来 | 浮窗放在 `Scroll` 之前，被滚动内容盖住 | 浮窗移到 `Scroll` 之后，并加一层透明背景用于点击收起；补 `shadow-lg` |
| 弹层里的分类下拉错位 | 浮层嵌在弹层内部，定位祖先不确定，被卡片裁切；`Select` 的 sheet 同样被裁 | 分类选择改为由外壳在根层绘制的浮层（`categoryPicker` 状态 + `CategoryPickerOverlay`），带遮罩、居中卡片、键盘安全区；字段文案读 accessor，选完立即更新 |

比对结论：列表、阅读页、抽屉、弹层、横屏双栏在颜色（`#FAF9F6`/`#111214`、`#F3F1EC`/`#16171A` 等）、字号（11.5/12.5/13.5/14.5/15/26）、间距与图标形状上与原型一致；正文为 16.5px / 30.5pt 行高，h1 26/33.8，与原型 computed style 相同。离线图片（SVG）可从本地路径正常渲染。

## Open questions

- 原型的 `author`、`feed.description`、阅读进度恢复、专注模式在手机上的取舍仍需联调确认。
- 原型在 360pt 宽度下工具栏会溢出（最后一个按钮被裁），我们收紧了内边距让 6 个按钮都可见，这是有意的偏差。
