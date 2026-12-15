export const CLI_VERSION = '0.1.0'

export const HELP_TEXT = `aa — AllinAssets CLI（v${CLI_VERSION}）

用法：aa <command> [options]

命令：
  login    登录并保存令牌
  org      组织管理
  repo     仓库管理
  clone    检出仓库到本地
  status   查看工作副本状态
  add      暂存改动
  commit   创建提交（审批单）
  log      查看修订历史
  diff     查看差异
  update   更新工作副本
  revert   还原改动
  lock     文件锁
`

/** 执行 CLI 命令，返回退出码 */
export function run(args: string[]): number {
  const command = args[0]

  if (!command || command === '--help' || command === '-h') {
    console.log(HELP_TEXT)
    return 0
  }

  if (command === '--version' || command === 'version') {
    console.log(CLI_VERSION)
    return 0
  }

  console.error(`aa: 未知命令 "${command}"（M1 骨架，命令尚未实现）`)
  return 1
}
