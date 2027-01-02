import { loginCommand } from './commands/auth'
import { lockCommand, locksCommand, unlockCommand } from './commands/lock'
import { orgCommand } from './commands/org'
import { releaseCommand } from './commands/release'
import { repoCommand } from './commands/repo'
import {
  addCommand,
  cloneCommand,
  commitCommand,
  diffCommand,
  logCommand,
  revertCommand,
  statusCommand,
  updateCommand,
} from './commands/workcopy'
import { defaultContext, type CliContext } from './context'
import { CliError } from './errors'
import { ApiError } from './http'

export const CLI_VERSION = '0.1.0'

export const HELP_TEXT = `aa — AllinAssets CLI（v${CLI_VERSION}）

用法：aa <command> [options]

命令：
  login <email> <password> [--server <url>]           登录并保存令牌
  org list | org create <slug> <name>                 组织管理
  repo list <org> | repo create <org> <slug> <name>   仓库管理
  release list <org>/<repo>                           查看已发行版本
  release publish <org>/<repo> <版本> <修订号> [--rules rules.json] 发行固定修订
  release lock-many <组织/仓库@版本>...                 输出多仓库锁
  release lock <org>/<repo> <版本>                     输出指定版本的锁文件
  clone <org>/<repo> [目录]                            检出仓库到本地
  status                                               查看工作副本状态
  add <路径...>                                        暂存改动（. = 全部）
  commit -m <说明>                                     创建提交（审批单）
  log [--limit N]                                      查看修订历史
  diff [from [to]]                                     查看差异（缺省看本地改动）
  update                                               更新工作副本
  revert [路径...]                                     还原改动
  lock <path> | unlock <path> | locks                  文件锁
  version | --version                                  版本
`

/** 执行 CLI 命令，返回退出码 */
export async function run(args: string[], ctx: CliContext = defaultContext()): Promise<number> {
  const [command, ...rest] = args
  try {
    switch (command) {
      case undefined:
      case '--help':
      case '-h':
        ctx.stdout(HELP_TEXT)
        return 0
      case '--version':
      case 'version':
        ctx.stdout(CLI_VERSION)
        return 0
      case 'login':
        return await loginCommand(rest, ctx)
      case 'org':
        return await orgCommand(rest, ctx)
      case 'repo':
        return await repoCommand(rest, ctx)
      case 'release':
        return await releaseCommand(rest, ctx)
      case 'clone':
        return await cloneCommand(rest, ctx)
      case 'status':
        return await statusCommand(rest, ctx)
      case 'add':
        return await addCommand(rest, ctx)
      case 'commit':
        return await commitCommand(rest, ctx)
      case 'log':
        return await logCommand(rest, ctx)
      case 'diff':
        return await diffCommand(rest, ctx)
      case 'update':
        return await updateCommand(rest, ctx)
      case 'revert':
        return await revertCommand(rest, ctx)
      case 'lock':
        return await lockCommand(rest, ctx)
      case 'unlock':
        return await unlockCommand(rest, ctx)
      case 'locks':
        return await locksCommand(rest, ctx)
      default:
        ctx.stderr(`aa: 未知命令 "${command}"（用 --help 查看命令清单）`)
        return 1
    }
  } catch (error) {
    if (error instanceof CliError || error instanceof ApiError) {
      ctx.stderr(`aa: ${error.message}`)
      return 1
    }
    ctx.stderr(`aa: ${error instanceof Error ? error.message : String(error)}`)
    return 1
  }
}
