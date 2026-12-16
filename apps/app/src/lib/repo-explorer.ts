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

export function categoryOf(path: string): AssetCat {
  const kind = previewKind(path)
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
