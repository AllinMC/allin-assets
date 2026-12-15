# ADR-0006：用户端 Web 与 Electron 共用同一套 SPA

## 状态

已接受

## 背景

用户端要同时有浏览器版与桌面版（Electron，跨 Windows / macOS）；用户希望「做一套设计就可以了」。同时禁止使用 Rust / Tauri。

## 决策

用户端只有一份 React SPA（`apps/app`）：浏览器直接用；Electron 只是壳（`apps/desktop`），加载同一份 SPA。差异化能力通过 `platform` 适配层（Electron preload / contextBridge 暴露 `window.allin`）显式判断；Electron 排在 P2（P1 先做 Web + CLI + 后端 + 管理端）。

## 理由

- 一套代码、一套设计、一套 UI 测试；不必维护两份界面。
- 浏览器端即可完成「浏览、上传、审批、预览」，前期 Web 就能测试。
- 将来要原生能力（本地目录、托盘、自动更新）再加壳，不影响 SPA。

## 后果

- Electron 里不能跑 Bun；它仍是 Node 环境 + Chromium，通过 HTTP API 与后端通信。
- 浏览器没有的本地文件能力，在 Web 中要隐藏或降级提示（仍由 CLI 完成检出）。
- Electron 壳 `loadURL` 远程地址时离线不可用；需要离线要打包本地 build。

## 备选方案

- Tauri（被禁止，Rust）。
- 为桌面端单独写一套 UI：维护两份界面，违背「一套设计」。
