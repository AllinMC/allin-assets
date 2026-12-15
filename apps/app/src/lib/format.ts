import type { ChangeAction, SubmissionStatus } from '@allin-assets/api-client'

/** 字节数格式化 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let index = 0
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024
    index++
  }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`
}

/** ISO 时间 → 本地可读时间 */
export function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export type PreviewKind = 'image' | 'audio' | 'model' | 'other'

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif'])
const AUDIO_EXT = new Set(['ogg', 'mp3', 'wav', 'm4a', 'flac', 'aac'])

/** 按扩展名判断预览类型 */
export function previewKind(path: string): PreviewKind {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  if (IMAGE_EXT.has(ext)) return 'image'
  if (AUDIO_EXT.has(ext)) return 'audio'
  if (ext === 'bbmodel') return 'model'
  return 'other'
}

const MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  avif: 'image/avif',
  ogg: 'audio/ogg',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  flac: 'audio/flac',
  aac: 'audio/aac',
}

/** 按扩展名推断 MIME（对象下载接口统一返回 octet-stream，预览时需按类型构造 Blob） */
export function mimeForPath(path: string): string | null {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  return MIME_BY_EXT[ext] ?? null
}

export function shortSha(sha: string): string {
  return sha.slice(0, 10)
}

export const STATUS_META: Record<SubmissionStatus, { label: string; className: string }> = {
  draft: {
    label: '草稿',
    className: 'bg-muted text-muted-foreground border-border',
  },
  in_review: {
    label: '待审批',
    className: 'bg-amber-500/15 text-amber-600 border-amber-500/30 dark:text-amber-300',
  },
  approved: {
    label: '已通过',
    className: 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30 dark:text-emerald-300',
  },
  rejected: {
    label: '已拒绝',
    className: 'bg-rose-500/15 text-rose-600 border-rose-500/30 dark:text-rose-300',
  },
  merged: {
    label: '已合并',
    className: 'bg-sky-500/15 text-sky-600 border-sky-500/30 dark:text-sky-300',
  },
}

export const ACTION_META: Record<
  ChangeAction,
  { label: string; letter: string; className: string }
> = {
  add: {
    label: '新增',
    letter: 'A',
    className: 'bg-emerald-500/15 text-emerald-600 border-emerald-500/30 dark:text-emerald-300',
  },
  modify: {
    label: '修改',
    letter: 'M',
    className: 'bg-amber-500/15 text-amber-600 border-amber-500/30 dark:text-amber-300',
  },
  delete: {
    label: '删除',
    letter: 'D',
    className: 'bg-rose-500/15 text-rose-600 border-rose-500/30 dark:text-rose-300',
  },
}
