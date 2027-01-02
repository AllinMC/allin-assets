import { Box, File, FileImage, FileText, Folder, Music } from 'lucide-react'
import { cn } from '@allin-assets/ui'
import { isTextPath, previewKind } from '@/lib/format'

/** 文件 / 文件夹图标（Windows 资源管理器风格配色） */
export function FileTypeIcon({
  path = '',
  modelFormat,
  folder = false,
  size = 14,
  className,
}: {
  path?: string
  modelFormat?: 'bbmodel'
  folder?: boolean
  size?: number
  className?: string
}) {
  if (folder) return <Folder size={size} className={cn('win-ic folder', className)} />
  const kind = previewKind(path, modelFormat)
  if (kind === 'image') return <FileImage size={size} className={cn('win-ic image', className)} />
  if (kind === 'audio') return <Music size={size} className={cn('win-ic audio', className)} />
  if (kind === 'model') return <Box size={size} className={cn('win-ic model', className)} />
  if (isTextPath(path)) return <FileText size={size} className={cn('win-ic text', className)} />
  return <File size={size} className={cn('win-ic other', className)} />
}
