# 代码风格与静态检查（防风格 / 质量漂移）

> 统一各组件的格式化与静态检查工具，并在接入 CI 后强制门禁——风格一致、低级问题挡在合并前。

## 1. 工具链

- **TypeScript / JavaScript（全仓，含 React）**：`eslint`（typescript-eslint）做 lint，`prettier` 做格式化；配置置于仓库根。
- **包管理与脚本**：`bun`（`bun install`、`bun run lint`、`bun run format:check`）。
- **依赖漏洞**：`osv-scanner`（或等价工具）作为入口，接入 CI 后纳入。
- 工具与规则版本固定在 `package.json` 与锁文件里。

## 2. 强制要求

- **本地**：提交前自行跑 `bun run lint` 与 `bun run format:check`，不把格式问题留给 CI。
- **CI 门禁**（接入 CI 后启用）：lint 与格式检查未过 → 不允许合并（与测试同级，见 `testing-and-quality.md`）。
- 禁用某条 lint 要在配置里集中声明并注明原因，不在代码里零散 `eslint-disable` 关闭。

## 3. 与现有规则的关系

- 本规则是 `testing-and-quality.md` 的补充：测试管"行为对不对"，静态检查管"写法干不干净"。
- 多语言仓库逐组件各选其一，配置文件放在对应组件工程内或仓库根，版本固定。
