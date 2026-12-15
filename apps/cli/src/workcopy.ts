import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { CliError } from './errors'

/** 清单里一条文件记录 */
export interface ManifestFile {
  sha256: string
  size: number
}

/** `.aa/manifest.json`：基线修订 + 路径 → 对象 */
export interface Manifest {
  revision: number
  files: Record<string, ManifestFile>
}

/** `.aa/config.json`：本工作副本对应的组织 / 仓库 */
export interface WorkcopyConfig {
  org: string
  repo: string
}

export interface Workcopy {
  root: string
  config: WorkcopyConfig
  manifest: Manifest
}

export interface LocalStatus {
  added: string[]
  modified: string[]
  deleted: string[]
}

/** 仓库内路径是否合法（与服务端规则一致） */
export function isValidRepoPath(path: string): boolean {
  if (!path || path.startsWith('/') || path.endsWith('/')) return false
  if (path.includes('\\') || path.includes('\0')) return false
  return path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..')
}

/** 把命令行输入的路径（相对 cwd）转成仓库内相对路径（posix） */
export function toRepoPath(root: string, cwd: string, input: string): string {
  const abs = resolve(cwd, input)
  const rel = relative(root, abs)
  if (!rel || rel.startsWith('..')) throw new CliError(`路径不在工作副本内：${input}`)
  const posix = rel.split(sep).join('/')
  if (!isValidRepoPath(posix)) throw new CliError(`非法路径：${input}`)
  return posix
}

export function readManifest(root: string): Manifest {
  try {
    const data = JSON.parse(readFileSync(join(root, '.aa', 'manifest.json'), 'utf8')) as Manifest
    return { revision: data.revision ?? 0, files: data.files ?? {} }
  } catch {
    throw new CliError('工作副本缺少 .aa/manifest.json')
  }
}

export function writeManifest(root: string, manifest: Manifest): void {
  mkdirSync(join(root, '.aa'), { recursive: true })
  writeFileSync(join(root, '.aa', 'manifest.json'), JSON.stringify(manifest, null, 2))
}

export function readStaged(root: string): string[] {
  try {
    const data = JSON.parse(readFileSync(join(root, '.aa', 'staged.json'), 'utf8')) as {
      paths?: string[]
    }
    return Array.isArray(data.paths) ? data.paths : []
  } catch {
    return []
  }
}

export function writeStaged(root: string, paths: string[]): void {
  mkdirSync(join(root, '.aa'), { recursive: true })
  writeFileSync(join(root, '.aa', 'staged.json'), JSON.stringify({ paths }, null, 2))
}

/** 从 cwd 向上查找工作副本根（含 .aa/config.json） */
export function findWorkcopy(cwd: string): Workcopy {
  let dir = resolve(cwd)
  for (;;) {
    const configPath = join(dir, '.aa', 'config.json')
    if (existsSync(configPath)) {
      const config = JSON.parse(readFileSync(configPath, 'utf8')) as WorkcopyConfig
      return { root: dir, config, manifest: readManifest(dir) }
    }
    const parent = dirname(dir)
    if (parent === dir) {
      throw new CliError('不在工作副本内：请先 aa clone，或在仓库目录下运行')
    }
    dir = parent
  }
}

/** 流式计算文件 sha256 与大小 */
export async function sha256OfFile(path: string): Promise<{ sha256: string; size: number }> {
  const hash = createHash('sha256')
  let size = 0
  for await (const chunk of Bun.file(path).stream()) {
    hash.update(chunk)
    size += chunk.byteLength
  }
  return { sha256: hash.digest('hex'), size }
}

/** 列出工作副本里的本地文件（相对路径，跳过 .aa/） */
export function listLocalFiles(root: string): string[] {
  const out: string[] = []
  const walk = (dir: string, prefix: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (prefix === '' && entry.name === '.aa') continue
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name
      if (entry.isDirectory()) walk(join(dir, entry.name), rel)
      else if (entry.isFile()) out.push(rel)
    }
  }
  walk(root, '')
  return out.sort()
}

/** 计算本地工作副本相对清单的改动（新增 / 修改 / 删除） */
export async function computeStatus(root: string, manifest: Manifest): Promise<LocalStatus> {
  const files = listLocalFiles(root)
  const disk = new Set(files)
  const added: string[] = []
  const modified: string[] = []
  const deleted: string[] = []

  for (const path of files) {
    const entry = manifest.files[path]
    if (!entry) {
      added.push(path)
      continue
    }
    const stat = await sha256OfFile(join(root, path))
    if (stat.sha256 !== entry.sha256 || stat.size !== entry.size) modified.push(path)
  }
  for (const path of Object.keys(manifest.files)) {
    if (!disk.has(path)) deleted.push(path)
  }
  return { added: added.sort(), modified: modified.sort(), deleted: deleted.sort() }
}
