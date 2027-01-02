import type { TreeEntry } from '@allin-assets/api-client'
import { isTextPath, previewKind } from '@/lib/format'

export type AssetCat = 'model' | 'image' | 'audio' | 'text' | 'other'

export const CATEGORY_KEYS: AssetCat[] = ['model', 'image', 'audio', 'text', 'other']

export const CATEGORY_META: Record<AssetCat, { label: string; color: string }> = {
  model: { label: '模型', color: '#8467e8' },
  image: { label: '图片', color: '#2f8fd9' },
  audio: { label: '音频', color: '#cf5a70' },
  text: { label: '文本', color: '#49a37a' },
  other: { label: '其他', color: '#8b96a7' },
}

export function categoryOf(path: string, modelFormat?: 'bbmodel'): AssetCat {
  const kind = previewKind(path, modelFormat)
  if (kind === 'model') return 'model'
  if (kind === 'image') return 'image'
  if (kind === 'audio') return 'audio'
  if (isTextPath(path)) return 'text'
  return 'other'
}

export function parseCategory(raw: string | null): 'all' | AssetCat | null {
  if (!raw) return null
  if (raw === 'all') return 'all'
  if ((CATEGORY_KEYS as string[]).includes(raw)) return raw as AssetCat
  return null
}

export interface RepoFolderListing {
  path: string
  name: string
  createdAt?: string
  modifiedAt?: string
  size: number
}

/**
 * 按当前目录拆分直接子文件夹与文件（Windows 资源管理器式浏览）。
 * 子文件夹的创建 / 修改时间取子树内最早的创建时间与最晚的修改时间。
 */
export function buildRepoListing(
  entries: TreeEntry[],
  dir: string,
): { folders: RepoFolderListing[]; files: TreeEntry[] } {
  const prefix = dir ? `${dir}/` : ''
  const folderMap = new Map<string, RepoFolderListing>()
  const files: TreeEntry[] = []

  for (const entry of entries) {
    if (!entry.path.startsWith(prefix)) continue
    const rest = entry.path.slice(prefix.length)
    if (!rest) continue
    const slash = rest.indexOf('/')
    if (slash === -1) {
      files.push(entry)
      continue
    }
    const name = rest.slice(0, slash)
    const path = `${prefix}${name}`
    let folder = folderMap.get(path)
    if (!folder) {
      folder = { path, name, size: 0 }
      folderMap.set(path, folder)
    }
    folder.size += entry.size
    if (entry.createdAt && (!folder.createdAt || entry.createdAt < folder.createdAt)) {
      folder.createdAt = entry.createdAt
    }
    if (entry.modifiedAt && (!folder.modifiedAt || entry.modifiedAt > folder.modifiedAt)) {
      folder.modifiedAt = entry.modifiedAt
    }
  }

  return {
    folders: [...folderMap.values()].sort((a, b) => a.path.localeCompare(b.path)),
    files: files.sort((a, b) => a.path.localeCompare(b.path)),
  }
}
