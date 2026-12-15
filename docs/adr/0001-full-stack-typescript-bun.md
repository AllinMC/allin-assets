# ADR-0001：采用全栈 TypeScript 与 Bun 运行时

## 状态

已接受

## 背景

AllinAssets 是新系统，需要覆盖后端 API、用户端 Web、管理端、CLI 以及后续 Electron 桌面壳。约束：不使用 Java 后端，不使用 Rust 组件（含 Tauri）；要求开发速度快，同时运行时内存占用要低。

## 决策

全栈 TypeScript：后端 **Bun + Hono + Drizzle + `bun:sqlite`**，前端 **React + Vite**，CLI 用 TypeScript 并通过 `bun build --compile` 产出单文件可执行；包管理统一用 bun。

## 理由

- 一套语言覆盖所有端，契约类型（zod）可前后端共享，开发速度最快。
- Bun 单进程 + 内置 `bun:sqlite`，无需独立数据库进程，常驻内存低（约 30–60 MB），可用 `--smol` 进一步压低。
- Hono 轻量，并自带类型化 RPC 客户端（`hc`），前端可获得服务端路由的类型。
- CLI 可用 bun 编译为单文件，用户无需安装运行时。

## 后果

- 需接受 Bun 生态成熟度风险；个别只兼容 Node 私有 API 的包可能不可用。
- Electron 内嵌的是 Node 运行时，不使用 Bun；两者通过 HTTP API 通信。
- 若未来需要切换运行时，涉及全部后端代码，须新写 ADR。

## 备选方案

- **Kotlin / Ktor**：JVM 启动与内存开销大，且用户明确不用 Java 后端。
- **Go 后端 + TypeScript 前端**：两套语言，无法「一把梭」，类型不能共享。
- **Node.js + Fastify**：可行，但内存占用略高，还需额外引入 SQLite 驱动与构建工具链。
