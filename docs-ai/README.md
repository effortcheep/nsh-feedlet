# docs-ai

feedlet 的产品与架构决策记录，不是任务日志。这里保留"为什么这样设计"的计划与实施结论；当前行为规范写在 `AGENTS.md` 和 nsh 官方文档里。

编号目录对应一项 substantial feature 或改变后续实现的非平凡决策：

- `000-plan.md`：动手前的 RFC 式计划（背景、目标、方案、备选与取舍）
- `001-action.md`：实施后的时间线与结论
- `002-...md` 及以后：同一决策的后续修正，并在 `000-plan.md` 的 Amendments 追加索引

## 索引

| 编号 | 主题 | 状态 |
| --- | --- | --- |
| [001](001-mobile-sqlite-store/000-plan.md) | 移动端 SQLite 离线存储与正文渲染 | Implemented（打包 / iOS / 异步封装待验证） |
| [002](002-design-feedlet-ui-reference/000-plan.md) | 墨阅 UI 原型与 nsh 端 1:1 还原 | Implemented（原型 + nsh UI 1:1；图标/字体/loading 见 004） |
