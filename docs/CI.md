# 持续集成

[GitHub Actions](../.github/workflows/ci.yml) 在面向 `master` 的拉取请求、主线推送、合并队列和手动运行时执行。工作流直接调用标准工具和仓库已有的构建命令，不在仓库中维护额外的 CI 或隐私扫描脚本。

- actionlint 检查工作流，Gitleaks 检查 Git 历史中的疑似凭据。拉取请求还检查补丁空白字符。
- 依赖使用冻结锁文件安装。质量、测试、构建、Web 回归并行执行，全部通过后汇总为 `CI passed`。
- 仅授予仓库内容读取权限。业务命令不回显原始输出，不上传测试数据、构建产物或日志附件。失败时按步骤名在本地复现。

## 本地复现

在 Linux 上使用 Node 22.24.0 和 Bun 1.5.0。按需执行与失败步骤对应的命令。

```sh
actionlint
gitleaks git --redact=100 --no-banner .
git diff --check origin/master...HEAD
bun install --frozen-lockfile --ignore-scripts
bun audit --audit-level=moderate
bun run typecheck
bun run lint
bun run format:check
bun test --timeout 45000
bun run build:web
bun run --cwd apps/admin build
bun build apps/server/src/index.ts --target=bun --outfile=apps/server/dist/server.js
bun run build:cli
apps/cli/dist/aa --help
node node_modules/playwright-core/cli.js install --with-deps --only-shell chromium
bun run test:web
```

提交前另行核对作者邮箱、PR 文本、示例配置、内网地址和构建产物。凭据扫描不能覆盖全部个人信息。发现凭据泄露时请按[安全说明](../SECURITY.md)处理。
