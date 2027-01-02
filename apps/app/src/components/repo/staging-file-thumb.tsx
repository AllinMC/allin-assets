import { useEffect, useState } from 'react'
import { previewKind } from '@/lib/format'
import type { StagedAsset } from '@/lib/staging'
import { FileTypeIcon } from '@/components/repo/file-type-icon'

/** 暂存素材缩略图：图片用本地 Blob URL 预览，其余按文件类型显示图标 */
export function StagingFileThumb({
  row,
  size = 30,
}: {
  row: Pick<StagedAsset, 'path' | 'file'>
  size?: number
}) {
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setFailed(false)
    if (previewKind(row.path) !== 'image') {
      setUrl(null)
      return
    }
    const next = URL.createObjectURL(row.file)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [row.file, row.path])

  if (url && !failed) {
    return (
      <img
        src={url}
        alt=""
        className="staging-thumb-image"
        style={{ width: size, height: size }}
        onError={() => setFailed(true)}
      />
    )
  }
  return <FileTypeIcon path={row.path} size={size} />
}
