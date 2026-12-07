# 002 — 墨阅 UI 原型与 nsh 端设计映射: Action Log

## Timeline

| Date | Change | Ref |
| --- | --- | --- |
| 2026-12-07 | AI Studio 生成初始 README（独立 git 仓库） | `design-feedlet/` commit `1328fee` |
| 2026-12-07 | 一次性铺开"墨阅" React/Vite/Express 原型：三栏 UI、订阅/分类/阅读、服务端抓取与样例数据 | `design-feedlet/` commit `25ad5bc` |
| 2026-12-07 | 建立本条记录，把原型明确为 UI 设计参考，归档与 001 的冲突裁决及 nsh 映射 | 本目录 `000-plan.md` |

## Outcome & current state（as of 2026-12-07）

- `design-feedlet/` 是带独立 `.git` 的 Web 原型，工作树干净；主仓库用 jj，`jj file list` 中不含该目录，两边不共享代码。
- 原型入口 `design-feedlet/src/App.tsx`；UI 在 `design-feedlet/src/components/`，数据形状在 `design-feedlet/src/types/rss.ts`，浏览器持久化在 `design-feedlet/src/lib/storage.ts`，样例数据在 `design-feedlet/src/lib/seedData.ts`，视觉系统与设计 token 在 `design-feedlet/src/index.css`，服务端代理与解析在 `design-feedlet/server.ts`、`design-feedlet/server/feedService.ts`。
- 主 nsh app 未改动：仍是 `App.tsx` 脚手架；Rust nshm（`ext/feedlet-store/`）、UI 页面和 SQLite 表仍在 001 的规划/早期 spike 阶段。
- 原型定位已写入 `AGENTS.md` 与 `docs-ai/README.md` 索引：仅作产品与视觉/交互参考，不发布、不进入主构建。

## Deviations from plan

- 原型先于本条文档产生，`000-plan.md` 是对既有实现的追认和映射，不是动手前的计划；其余无。
- 原型中"退订级联删文章、强制 HTML→Markdown、手动离线保存、明暗二态主题"与 001/002 已定方案冲突，按主项目决策执行，不移植原型行为。

## Open questions

- `design-feedlet/` 是否长期保留在主仓库工作区、是否随 nsh UI 实现同步更新，尚未决定。
- 阅读排版、进度条、专注模式等原型细节是否进入首版手机 UI，待 UI 实现排期时确认；详见 `000-plan.md` 的 Open questions。
