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
export function previewKind(path: string, modelFormat?: 'bbmodel'): PreviewKind {
  if (modelFormat && /\.json$/i.test(path)) return 'model'
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  if (IMAGE_EXT.has(ext)) return 'image'
  if (AUDIO_EXT.has(ext)) return 'audio'
  if (ext === 'bbmodel') return 'model'
  return 'other'
}

const TEXT_EXT = new Set([
  'txt',
  'mcmeta',
  'glsl',
  'fsh',
  'vsh',
  'lang',
  'md',
  'json',
  'yml',
  'yaml',
  'xml',
  'csv',
  'log',
  'ini',
  'html',
  'htm',
  'css',
  'scss',
  'less',
  'js',
  'mjs',
  'cjs',
  'jsx',
  'ts',
  'tsx',
  'vue',
  'svelte',
  'py',
  'java',
  'kt',
  'kts',
  'sh',
  'bash',
  'zsh',
  'bat',
  'ps1',
  'sql',
  'toml',
  'properties',
  'env',
  'cfg',
  'conf',
])

/** 是否可按纯文本展示（用于文本文件预览 / 对比） */
export function isTextPath(path: string): boolean {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  return TEXT_EXT.has(ext)
}

/** 是否为可直接渲染的 HTML 网页文件 */
export function isHtmlPath(path: string): boolean {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  return ext === 'html' || ext === 'htm'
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
  ttf: 'font/ttf',
  otf: 'font/otf',
  woff: 'font/woff',
  woff2: 'font/woff2',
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
    className: 'ide-chip draft',
  },
  in_review: {
    label: '待审批',
    className: 'ide-chip pending',
  },
  approved: {
    label: '已通过',
    className: 'ide-chip approved',
  },
  rejected: {
    label: '已拒绝',
    className: 'ide-chip rejected',
  },
  merged: {
    label: '已合并',
    className: 'ide-chip merged',
  },
}

export const ACTION_META: Record<
  ChangeAction,
  { label: string; letter: string; className: string }
> = {
  add: {
    label: '新增',
    letter: 'A',
    className: 'ide-stbox A',
  },
  modify: {
    label: '修改',
    letter: 'M',
    className: 'ide-stbox M',
  },
  delete: {
    label: '删除',
    letter: 'D',
    className: 'ide-stbox D',
  },
}

const FILE_TYPE_LABEL: Record<string, string> = {
  png: 'PNG 图像',
  jpg: 'JPG 图像',
  jpeg: 'JPEG 图像',
  gif: 'GIF 图像',
  webp: 'WebP 图像',
  svg: 'SVG 图像',
  bmp: 'BMP 图像',
  avif: 'AVIF 图像',
  wav: 'WAV 音频',
  mp3: 'MP3 音频',
  ttf: 'font/ttf',
  otf: 'font/otf',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ogg: 'OGG 音频',
  m4a: 'M4A 音频',
  flac: 'FLAC 音频',
  aac: 'AAC 音频',
  bbmodel: 'Blockbench 模型',
  html: 'HTML 文档',
  htm: 'HTML 文档',
  css: 'CSS 样式表',
  scss: 'SCSS 样式表',
  js: 'JavaScript 文件',
  mjs: 'JavaScript 文件',
  ts: 'TypeScript 文件',
  tsx: 'TypeScript 文件',
  jsx: 'JavaScript 文件',
  py: 'Python 文件',
  java: 'Java 文件',
  sql: 'SQL 文件',
  toml: 'TOML 文件',
  txt: '文本文档',
  md: 'Markdown 文档',
  json: 'JSON 文件',
  yml: 'YAML 文件',
  yaml: 'YAML 文件',
  xml: 'XML 文件',
  csv: 'CSV 文件',
}

/** Windows 资源管理器风格的文件类型标签 */
export function fileTypeLabel(path: string, modelFormat?: 'bbmodel'): string {
  if (modelFormat && /\.json$/i.test(path)) return 'Blockbench 模型 · JSON'
  const name = path.split('/').pop() ?? path
  const dot = name.lastIndexOf('.')
  if (dot <= 0) return '文件'
  const ext = name.slice(dot + 1).toLowerCase()
  return FILE_TYPE_LABEL[ext] ?? `${ext.toUpperCase()} 文件`
}
