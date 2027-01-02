import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import type { CliContext } from '../context'
import { CliError } from '../errors'
import { ApiClient } from '../http'
import {
  computeStatus,
  findWorkcopy,
  readStaged,
  sha256OfFile,
  toRepoPath,
  writeManifest,
  writeStaged,
  type ManifestFile,
} from '../workcopy'

interface TreeEntry {
  path: string
  kind: string
  sha256: string
  size: number
}

const ACTION_LETTER: Record<string, string> = { add: 'A', modify: 'M', delete: 'D' }

function writeWorkcopyConfig(root: string, org: string, repo: string) {
  mkdirSync(join(root, '.aa'), { recursive: true })
  writeFileSync(join(root, '.aa', 'config.json'), JSON.stringify({ org, repo }, null, 2))
}

/** aa clone <org>/<repo> [目录] */
export async function cloneCommand(args: string[], ctx: CliContext): Promise<number> {
  const positional: string[] = []
  let serverArg: string | undefined
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!
    if (arg === '--server') serverArg = args[++i]
    else positional.push(arg)
  }
  const spec = positional[0]
  if (!spec || !spec.includes('/')) throw new CliError('用法：aa clone <org>/<repo> [目录]')
  const [org, repo] = spec.split('/') as [string, string]
  const target = resolve(ctx.cwd, positional[1] ?? repo)
  if (existsSync(join(target, '.aa', 'config.json'))) {
    throw new CliError(`目录已是工作副本：${target}`)
  }

  const api = new ApiClient(ctx, serverArg)
  const detail = await api.request<{ repo: { latestRevision: number } }>(
    `/api/v1/orgs/${org}/repos/${repo}`,
  )
  const revision = detail.repo.latestRevision
  const files: Record<string, ManifestFile> = {}
  if (revision > 0) {
    const tree = await api.request<{ entries: TreeEntry[] }>(
      `/api/v1/orgs/${org}/repos/${repo}/tree?rev=${revision}`,
    )
    for (const entry of tree.entries) {
      const bytes = await api.download(`/api/v1/orgs/${org}/repos/${repo}/objects/${entry.sha256}`)
      const dest = join(target, entry.path)
      mkdirSync(dirname(dest), { recursive: true })
      await Bun.write(dest, bytes)
      files[entry.path] = { sha256: entry.sha256, size: entry.size }
    }
  }
  writeWorkcopyConfig(target, org, repo)
  writeManifest(target, { revision, files })
  ctx.stdout(
    `已克隆 ${org}/${repo} 到 ${target}（r${revision}，${Object.keys(files).length} 个文件）`,
  )
  return 0
}

/** aa status */
export async function statusCommand(_args: string[], ctx: CliContext): Promise<number> {
  const wc = findWorkcopy(ctx.cwd)
  const status = await computeStatus(wc.root, wc.manifest)
  const lines: string[] = []
  for (const path of status.added) lines.push(`A  ${path}`)
  for (const path of status.modified) lines.push(`M  ${path}`)
  for (const path of status.deleted) lines.push(`D  ${path}`)
  if (lines.length === 0) ctx.stdout(`工作副本干净（r${wc.manifest.revision}）`)
  else for (const line of lines) ctx.stdout(line)
  return 0
}

/** aa add <路径...>（可用 . 表示全部改动） */
export async function addCommand(args: string[], ctx: CliContext): Promise<number> {
  if (args.length === 0) throw new CliError('用法：aa add <路径...>（可用 . 表示全部改动）')
  const wc = findWorkcopy(ctx.cwd)
  const status = await computeStatus(wc.root, wc.manifest)
  const changed = [...status.added, ...status.modified, ...status.deleted]
  const toAdd = new Set<string>()

  for (const arg of args) {
    if (arg === '.') {
      for (const path of changed) toAdd.add(path)
      continue
    }
    const rel = toRepoPath(wc.root, ctx.cwd, arg)
    let matched = false
    for (const path of changed) {
      if (path === rel || path.startsWith(`${rel}/`)) {
        toAdd.add(path)
        matched = true
      }
    }
    if (!matched) throw new CliError(`没有改动：${arg}`)
  }

  const staged = new Set(readStaged(wc.root))
  for (const path of toAdd) staged.add(path)
  writeStaged(wc.root, [...staged].sort())
  ctx.stdout(`已暂存 ${toAdd.size} 个路径`)
  return 0
}

/** aa commit -m <说明> [--description <描述>]：上传对象并创建审批单 */
export async function commitCommand(args: string[], ctx: CliContext): Promise<number> {
  let message: string | undefined
  let description: string | undefined
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!
    if (arg === '-m' || arg === '--message') message = args[++i]
    else if (arg === '--description') description = args[++i]
  }
  if (!message) throw new CliError('用法：aa commit -m <提交说明> [--description <描述>]')

  const wc = findWorkcopy(ctx.cwd)
  const staged = readStaged(wc.root)
  if (staged.length === 0) throw new CliError('没有暂存的改动：先运行 aa add')

  const status = await computeStatus(wc.root, wc.manifest)
  const added = new Set(status.added)
  const modified = new Set(status.modified)
  const deleted = new Set(status.deleted)
  const api = new ApiClient(ctx)
  const org = wc.config.org
  const repo = wc.config.repo
  const changes: { path: string; action: 'add' | 'modify' | 'delete'; sha256?: string }[] = []

  for (const path of staged) {
    if (added.has(path) || modified.has(path)) {
      const abs = join(wc.root, path)
      const bytes = new Uint8Array(await Bun.file(abs).arrayBuffer())
      const { sha256 } = await sha256OfFile(abs)
      await api.request(`/api/v1/orgs/${org}/repos/${repo}/objects/${sha256}`, {
        method: 'PUT',
        raw: bytes,
      })
      changes.push({ path, action: added.has(path) ? 'add' : 'modify', sha256 })
    } else if (deleted.has(path)) {
      changes.push({ path, action: 'delete' })
    }
  }
  if (changes.length === 0) throw new CliError('暂存的路径没有实际改动')

  const created = await api.request<{ submission: { id: string; status: string } }>(
    `/api/v1/orgs/${org}/repos/${repo}/submissions`,
    {
      method: 'POST',
      body: { title: message, description, baseRevision: wc.manifest.revision, changes },
    },
  )
  writeStaged(wc.root, [])
  ctx.stdout(`已创建审批单 ${created.submission.id}（${created.submission.status}）`)
  return 0
}

/** aa log [--limit N] */
export async function logCommand(args: string[], ctx: CliContext): Promise<number> {
  let limit: string | undefined
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--limit') limit = args[++i]
  }
  const wc = findWorkcopy(ctx.cwd)
  const api = new ApiClient(ctx)
  const query = limit ? `?limit=${encodeURIComponent(limit)}` : ''
  const data = await api.request<{
    items: { number: number; message: string; createdAt: string }[]
  }>(`/api/v1/orgs/${wc.config.org}/repos/${wc.config.repo}/commits${query}`)
  if (data.items.length === 0) {
    ctx.stdout('（暂无修订）')
    return 0
  }
  for (const item of data.items) ctx.stdout(`r${item.number} ${item.message} (${item.createdAt})`)
  return 0
}

/** aa diff：无参数看本地改动；带修订号（from to）看服务端两修订差异 */
export async function diffCommand(args: string[], ctx: CliContext): Promise<number> {
  const wc = findWorkcopy(ctx.cwd)
  const positional: string[] = []
  let from: string | undefined
  let to: string | undefined
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!
    if (arg === '--from') from = args[++i]
    else if (arg === '--to') to = args[++i]
    else if (!arg.startsWith('-')) positional.push(arg)
  }

  if (from !== undefined || to !== undefined || positional.length > 0) {
    if (from === undefined) from = positional[0]
    if (to === undefined) to = positional[1]
    const qs = new URLSearchParams()
    if (from !== undefined) qs.set('from', from)
    if (to !== undefined) qs.set('to', to)
    const api = new ApiClient(ctx)
    const data = await api.request<{
      from: number
      to: number
      entries: { path: string; action: 'add' | 'modify' | 'delete' }[]
    }>(`/api/v1/orgs/${wc.config.org}/repos/${wc.config.repo}/diff?${qs.toString()}`)
    if (data.entries.length === 0) {
      ctx.stdout(`（无差异 r${data.from} → r${data.to}）`)
      return 0
    }
    for (const entry of data.entries) {
      ctx.stdout(`${ACTION_LETTER[entry.action] ?? entry.action}  ${entry.path}`)
    }
    return 0
  }

  const status = await computeStatus(wc.root, wc.manifest)
  const lines: string[] = []
  for (const path of status.added) lines.push(`A  ${path}`)
  for (const path of status.modified) lines.push(`M  ${path}`)
  for (const path of status.deleted) lines.push(`D  ${path}`)
  if (lines.length === 0) ctx.stdout('（无本地改动）')
  else for (const line of lines) ctx.stdout(line)
  return 0
}

/** aa update：拉最新修订（本地有冲突改动时拒绝） */
export async function updateCommand(_args: string[], ctx: CliContext): Promise<number> {
  const wc = findWorkcopy(ctx.cwd)
  const api = new ApiClient(ctx)
  const org = wc.config.org
  const repo = wc.config.repo
  const detail = await api.request<{ repo: { latestRevision: number } }>(
    `/api/v1/orgs/${org}/repos/${repo}`,
  )
  const latest = detail.repo.latestRevision
  if (latest === wc.manifest.revision) {
    ctx.stdout(`已是最新（r${latest}）`)
    return 0
  }

  const newFiles: Record<string, ManifestFile> = {}
  if (latest > 0) {
    const tree = await api.request<{ entries: TreeEntry[] }>(
      `/api/v1/orgs/${org}/repos/${repo}/tree?rev=${latest}`,
    )
    for (const entry of tree.entries) {
      newFiles[entry.path] = { sha256: entry.sha256, size: entry.size }
    }
  }

  const status = await computeStatus(wc.root, wc.manifest)
  const modified = new Set(status.modified)
  const conflicts: string[] = []

  for (const path of [...status.added, ...status.modified]) {
    const local = await sha256OfFile(join(wc.root, path))
    const target = newFiles[path]
    if (modified.has(path)) {
      if (!target || target.sha256 !== local.sha256) conflicts.push(path)
    } else if (target && target.sha256 !== local.sha256) {
      conflicts.push(path)
    }
  }
  for (const path of status.deleted) {
    const target = newFiles[path]
    if (target && target.sha256 !== wc.manifest.files[path]?.sha256) conflicts.push(path)
  }
  if (conflicts.length > 0) {
    throw new CliError(`本地改动与最新修订冲突：${conflicts.join(', ')}（请先提交或 aa revert）`)
  }

  const locallyDeleted = new Set(status.deleted)
  for (const [path, entry] of Object.entries(newFiles)) {
    if (locallyDeleted.has(path)) continue
    const abs = join(wc.root, path)
    if (existsSync(abs)) {
      const localSha = (await sha256OfFile(abs)).sha256
      if (localSha === entry.sha256) continue
    }
    const bytes = await api.download(`/api/v1/orgs/${org}/repos/${repo}/objects/${entry.sha256}`)
    mkdirSync(dirname(abs), { recursive: true })
    await Bun.write(abs, bytes)
  }
  for (const path of Object.keys(wc.manifest.files)) {
    if (newFiles[path]) continue
    const abs = join(wc.root, path)
    if (existsSync(abs)) rmSync(abs, { force: true })
  }

  writeManifest(wc.root, { revision: latest, files: newFiles })
  ctx.stdout(
    `已更新 r${wc.manifest.revision} → r${latest}（${Object.keys(newFiles).length} 个文件）`,
  )
  return 0
}

/** aa revert [路径...]：还原本地改动（不传路径 = 全部） */
export async function revertCommand(args: string[], ctx: CliContext): Promise<number> {
  const wc = findWorkcopy(ctx.cwd)
  const status = await computeStatus(wc.root, wc.manifest)
  const changed = [...status.added, ...status.modified, ...status.deleted]

  let targets: string[]
  if (args.length === 0) {
    targets = changed
  } else {
    const set = new Set<string>()
    for (const arg of args) {
      const rel = toRepoPath(wc.root, ctx.cwd, arg)
      const matched = changed.filter((path) => path === rel || path.startsWith(`${rel}/`))
      if (matched.length === 0) throw new CliError(`没有可还原的改动：${arg}`)
      for (const path of matched) set.add(path)
    }
    targets = [...set]
  }

  const api = new ApiClient(ctx)
  for (const path of targets) {
    const abs = join(wc.root, path)
    const entry = wc.manifest.files[path]
    if (entry) {
      const bytes = await api.download(
        `/api/v1/orgs/${wc.config.org}/repos/${wc.config.repo}/objects/${entry.sha256}`,
      )
      mkdirSync(dirname(abs), { recursive: true })
      await Bun.write(abs, bytes)
    } else if (existsSync(abs)) {
      rmSync(abs, { force: true })
    }
  }

  const staged = readStaged(wc.root).filter((path) => !targets.includes(path))
  writeStaged(wc.root, staged)
  ctx.stdout(`已还原 ${targets.length} 个路径`)
  return 0
}
