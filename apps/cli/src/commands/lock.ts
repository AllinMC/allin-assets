import type { CliContext } from '../context'
import { CliError } from '../errors'
import { ApiClient } from '../http'
import { findWorkcopy, toRepoPath } from '../workcopy'

interface LockInfo {
  id: string
  path: string
  holderId: string
  expiresAt: string
}

/** aa lock <path> */
export async function lockCommand(args: string[], ctx: CliContext): Promise<number> {
  const input = args.find((arg) => !arg.startsWith('-'))
  if (!input) throw new CliError('用法：aa lock <path>')
  const wc = findWorkcopy(ctx.cwd)
  const api = new ApiClient(ctx)
  const data = await api.request<{ lock: LockInfo }>(
    `/api/v1/orgs/${wc.config.org}/repos/${wc.config.repo}/locks`,
    { method: 'POST', body: { path: toRepoPath(wc.root, ctx.cwd, input) } },
  )
  ctx.stdout(`已锁定 ${data.lock.path}（到期 ${data.lock.expiresAt}）`)
  return 0
}

/** aa unlock <path> */
export async function unlockCommand(args: string[], ctx: CliContext): Promise<number> {
  const input = args.find((arg) => !arg.startsWith('-'))
  if (!input) throw new CliError('用法：aa unlock <path>')
  const wc = findWorkcopy(ctx.cwd)
  const path = toRepoPath(wc.root, ctx.cwd, input)
  const api = new ApiClient(ctx)
  const data = await api.request<{ items: LockInfo[] }>(
    `/api/v1/orgs/${wc.config.org}/repos/${wc.config.repo}/locks`,
  )
  const lock = data.items.find((item) => item.path === path)
  if (!lock) throw new CliError(`该路径没有锁：${path}`)
  await api.request(`/api/v1/orgs/${wc.config.org}/repos/${wc.config.repo}/locks/${lock.id}`, {
    method: 'DELETE',
  })
  ctx.stdout(`已解锁 ${path}`)
  return 0
}

/** aa locks */
export async function locksCommand(_args: string[], ctx: CliContext): Promise<number> {
  const wc = findWorkcopy(ctx.cwd)
  const api = new ApiClient(ctx)
  const data = await api.request<{ items: LockInfo[] }>(
    `/api/v1/orgs/${wc.config.org}/repos/${wc.config.repo}/locks`,
  )
  if (data.items.length === 0) {
    ctx.stdout('（无锁）')
    return 0
  }
  for (const item of data.items) {
    ctx.stdout(`${item.path}\tholder=${item.holderId}\texpires=${item.expiresAt}`)
  }
  return 0
}
