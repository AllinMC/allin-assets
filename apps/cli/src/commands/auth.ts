import { loadConfig, saveConfig } from '../config'
import type { CliContext } from '../context'
import { CliError } from '../errors'

/** aa login <email> <password> [--server <url>]：登录后创建 CLI 令牌并写入配置 */
export async function loginCommand(args: string[], ctx: CliContext): Promise<number> {
  const positional: string[] = []
  let serverArg: string | undefined
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!
    if (arg === '--server') {
      serverArg = args[++i]
      if (!serverArg) throw new CliError('--server 缺少地址')
    } else {
      positional.push(arg)
    }
  }
  const email = positional[0]
  const password = positional[1]
  if (!email || !password) {
    throw new CliError('用法：aa login <email> <password> [--server <url>]')
  }

  const serverUrl = (serverArg ?? ctx.env.AA_SERVER ?? loadConfig(ctx)?.serverUrl)?.replace(
    /\/+$/,
    '',
  )
  if (!serverUrl) throw new CliError('缺少服务器地址：请用 --server 指定')

  const res = await fetch(`${serverUrl}/api/v1/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })
  const loginJson = (await res.json().catch(() => null)) as {
    error?: { message?: string }
  } | null
  if (!res.ok) throw new CliError(loginJson?.error?.message ?? `登录失败（HTTP ${res.status}）`)

  const cookie = res.headers
    .getSetCookie()
    .map((item) => item.split(';')[0] ?? '')
    .find((pair) => pair.startsWith('allin_session='))
  if (!cookie) throw new CliError('登录响应没有返回会话 Cookie')

  const tokenRes = await fetch(`${serverUrl}/api/v1/auth/tokens`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ name: 'aa-cli' }),
  })
  const tokenJson = (await tokenRes.json().catch(() => null)) as {
    token?: string
    error?: { message?: string }
  } | null
  if (!tokenRes.ok || !tokenJson?.token) {
    throw new CliError(tokenJson?.error?.message ?? `创建令牌失败（HTTP ${tokenRes.status}）`)
  }

  saveConfig(ctx, { serverUrl, token: tokenJson.token, email })
  ctx.stdout(`已登录 ${email}（服务器 ${serverUrl}）`)
  return 0
}
