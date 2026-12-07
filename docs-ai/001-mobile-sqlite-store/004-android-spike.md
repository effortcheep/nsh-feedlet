# 001.004 — Android 设备上的 rusqlite / FTS5 验证

## Context

为验证 000-plan 的关键前提，在已连接的 Android 设备（V2301A，arm64-v8a）上做了最小 mixed-app spike：Rust nshm 打开 SQLite、写入一行中文标题、用 FTS5 trigram tokenizer 做子串搜索。项目仍是脚手架 UI，只加了一个 probe 文本。

## Change

| 步骤 | 结果 |
| --- | --- |
| 建 `ext/feedlet-store/` Cargo crate，`rusqlite 0.43` + `bundled` | `nsh add --path ext/feedlet-store` 成功，`nsh.json` / `nsh.lock` 已登记依赖 |
| `nsh check` | Rust crate 与 TS 检查通过，生成 `.nsh/types/feedlet-store.d.ts` |
| `nsh test` | Rust 单测 `sqlite_crud_and_trigram_match` 通过；首个 headless TS 测试也通过 |
| `nsh run --target android` | 编译 `libnsh.so`（arm64-v8a）、安装开发宿主到设备并连接成功 |
| 设备 UI 上的 probe 结果 | `sqlite=3.54.1; db=/data/user/0/com.longbridge.nsh.host/files/nsh/com.effort.feedlet/feedlet-spike.sqlite3; row=一些关于开发的杂谈话题 - 中大型 AI 项目工程治理（上）; fts_hits=1` |

结论：`rusqlite` bundled 能交叉编译并在 Android 上运行；`dataDir` 可写；SQLite 3.54.1 支持 `tokenize="trigram"`，中文子串"工程治理"能命中。

## Refs

jj change `strponts`（`feat(store): spike rusqlite native module on Android`，未提交）；无 GitHub PR。

## Current state（2026-12-07）

关键文件：`ext/feedlet-store/Cargo.toml`、`ext/feedlet-store/src/lib.rs`、`ext/feedlet-store/Cargo.lock`、`nsh.json`、`nsh.lock`、`App.tsx`、`App.test.tsx`、`tsconfig.json`。`Store.probe(dir: string): string` 目前是同步方法，TSX 传入 `process.dataDir`。

## Deviations from plan / 发现的坑

- Rust 原生模块里直接调 `data_dir()` 抛 `no reactive runtime: signals are used on the engine thread, while components run`；改成 TSX 读 `process.dataDir` 并传参后正常。
- `pub async fn` + `blocking(...)` 的结果写回 signal / resource 时同样触发该 panic；spike 改成同步模块方法。正式数据层的安全异步封装待定。
- headless 默认平台是 iOS，会让 probe 触碰设备路径；`App.test.tsx` 改用 `{ platform: "linux" }` 跳过。
- 工作副本里另有独立的 React 原型目录 `design-feedlet/`（另一个 git 仓库）；`tsconfig.json` 加了 `exclude` 以免 `nsh check` 扫到它的浏览器代码。

## Open questions

- `nsh package --target android` 正式打包、iOS 目标和签名尚未验证。
- native module 的异步调用如何安全地把结果交给响应式图，尚未定。
- app id 商店查重与文章保留策略仍未定（见 000-plan）。
