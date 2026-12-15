# ADR-0005：统一组件库 shadcn/ui + Tailwind CSS

## 状态

已接受

## 背景

用户要求「所有端用一套组件库」、不要 Ant Design；用户端与管理端需要统一的设计语言。

## 决策

采用 **shadcn/ui（Radix UI + Tailwind CSS）** 作为唯一组件库；配套 **TanStack Table**（管理端表格）、**TanStack Query**（数据请求）、**react-hook-form + zod**（表单校验）、**lucide-react**（图标）、**sonner**（toast）。组件源码落入 `packages/ui`，用户端与管理端共用。

## 理由

- shadcn/ui 的组件是「复制进仓库的源码」，可完全掌控 design token、主题与样式，实现「一套设计贯穿两端」。
- 基于 Radix 的无障碍原语，生态最大（npm 周下载约 1900 万）。
- Tailwind 的 CSS 变量主题可让用户端与管理端共享同一套颜色 / 间距 / 圆角。

## 后果

- 需要自己组装组件（不是开箱即用的全家桶）：表格用 TanStack Table，表单用 react-hook-form + zod。
- 没有 Ant Design 那种现成的「后台管理系统全家桶」，管理端的表格 / 表单需按常用模式自行封装。
- 组件源码入库，需自行跟进升级。

## 备选方案

- **Ant Design**：用户明确不要。
- **Mantine**：开箱组件多，但有自己的设计语言，难做到「完全自己的设计」。
- **MUI**：Material 风格重，不适合自定义设计。

