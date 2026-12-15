import { homedir } from 'node:os'
import { join } from 'node:path'

/** CLI 运行上下文（便于测试注入 cwd / 环境变量 / 输出） */
export interface CliContext {
  cwd: string
  env: Record<string, string | undefined>
  stdout: (line: string) => void
  stderr: (line: string) => void
}

/** 默认运行上下文（真实终端） */
export function defaultContext(): CliContext {
  return { cwd: process.cwd(), env: process.env, stdout: console.log, stderr: console.error }
}

/** CLI 配置目录（默认 ~/.aa，可用 AA_HOME 覆盖） */
export function aaHome(ctx: CliContext): string {
  return ctx.env.AA_HOME ?? join(homedir(), '.aa')
}
