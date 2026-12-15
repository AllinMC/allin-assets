import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { aaHome, type CliContext } from './context'
import { CliError } from './errors'

export interface CliConfig {
  serverUrl: string
  token?: string
  email?: string
}

export function configFile(ctx: CliContext): string {
  return join(aaHome(ctx), 'config.json')
}

export function loadConfig(ctx: CliContext): CliConfig | null {
  try {
    const data = JSON.parse(readFileSync(configFile(ctx), 'utf8')) as CliConfig
    return typeof data.serverUrl === 'string' ? data : null
  } catch {
    return null
  }
}

export function saveConfig(ctx: CliContext, config: CliConfig): void {
  mkdirSync(aaHome(ctx), { recursive: true })
  writeFileSync(configFile(ctx), JSON.stringify(config, null, 2))
}

/** 解析服务器地址（显式参数 > AA_SERVER 环境变量 > 配置文件） */
export function resolveServer(ctx: CliContext, explicit?: string): string {
  const server = explicit ?? ctx.env.AA_SERVER ?? loadConfig(ctx)?.serverUrl
  if (!server) throw new CliError('缺少服务器地址：请用 --server 指定或先运行 aa login')
  return server.replace(/\/+$/, '')
}

/** 解析访问令牌（AA_TOKEN 环境变量 > 配置文件） */
export function resolveToken(ctx: CliContext): string | undefined {
  return ctx.env.AA_TOKEN ?? loadConfig(ctx)?.token
}
