# 持续集成

[CI 工作流](../.github/workflows/ci.yml) 在目标为 `master` 的拉取请求、主分支推送、合并队列和手动运行时执行。手动入口在工作流进入默认分支后可用。汇总检查名为 `CI passed`。如需强制执行，仓库管理员可将该检查设为合并前必需检查。

## 检查范围

1. 隐私与工作流。先检查跟踪文件、PR 标题和正文，再检查工作流语法、提交差异和凭据。Gitleaks 扫描比较区间的 Git 历史，缺少基准时检查可达历史。比较基准存在但无法解析时任务失败。
2. 质量。使用公共 npm 仓库、冻结的依赖锁，关闭安装脚本。依赖审计拦截中危及以上公告，随后检查类型、ESLint 和格式。
3. 测试。在隔离的临时数据库和对象目录运行单元、集成和 CLI 端到端测试。
4. 构建。构建用户端、管理端、服务端和 Linux CLI，运行 CLI 帮助命令，检查静态产物和服务端脚本中的敏感信息。
5. Web 回归。在临时环境中使用 Playwright 的 Chromium 运行非可视化断言，覆盖登录、仓库导航、个人暂存、审批、发行与下载。
6. 汇总。前置检查失败、被取消或跳过时，汇总不会判为成功。

## 本地复现

在 Linux x64 上使用 Bun 1.5.0、Node 22.24.0、Python 3、Git、curl 和 tar。使用完整克隆，在仓库根目录执行以下命令。

```sh
BASE_SHA="$(git rev-parse origin/master)" bash .github/scripts/ci.sh privacy
bash .github/scripts/ci.sh install
bash .github/scripts/ci.sh quality
bash .github/scripts/ci.sh test
bash .github/scripts/ci.sh build
bash .github/scripts/ci.sh web
```

Web 步骤会安装浏览器和系统依赖。已有匹配浏览器时可直接运行 `bun run test:web`。各阶段的具体命令见 [ci.sh](../.github/scripts/ci.sh)。需要定位失败原因时，只在受控本地环境单独运行对应命令，检查输出后再分享最小复现。

## 公开输出与权限

- 工作流使用只读仓库权限。使用 GitHub 托管的临时运行器，不读部署凭据，不连接私有业务环境，不推送、不部署、不发布制品。
- 第三方动作固定到提交，下载的检查工具验证 SHA-256。升级时同时核对上游来源、版本和摘要。
- 业务命令的标准输出与错误输出进入临时文件，退出时清理。隐私检查只列规则和数量，工作流不上传原始报告、测试数据库、录屏、构建包或缓存。
- 提交前可运行 `python3 -I .github/scripts/privacy.py`。扫描无法收回已公开的数据。发现真实凭据时先撤销并轮换，再按 [安全说明](../SECURITY.md) 私下报告，勿在公开讨论中粘贴原文。
