import { useQuery } from '@tanstack/react-query'
import { detectBlockbench, objectUrl, type TreeEntry } from '@allin-assets/api-client'
import { useEffect, useState } from 'react'

// 历史修订或对比项可能没有格式索引。只探测用户实际打开的 JSON，合并详情和编辑页的并发读取。
export function useModelJson(org: string, repo: string, entry: TreeEntry) {
  const url = objectUrl(org, repo, entry.sha256)
  const query = useQuery({
    queryKey: ['json-preview', url],
    enabled: !entry.modelFormat && /\.json$/i.test(entry.path) && entry.size <= 32 * 1024 ** 2,
    staleTime: Infinity,
    gcTime: 60000,
    queryFn: async () => {
      const res = await fetch(url)
      if (!res.ok) throw Error('无法读取文件')
      const data = await res.blob()
      return { data, model: await detectBlockbench(data) }
    },
  })
  return {
    model: entry.modelFormat ?? (query.data?.model ? 'bbmodel' : undefined),
    loading: query.isLoading,
    blob: query.data?.data,
  } as const
}
export function usePreviewUrl(blob?: Blob) {
  const [value, set] = useState<{ blob: Blob; url: string }>()
  useEffect(() => {
    if (!blob) return
    const url = URL.createObjectURL(blob)
    set({ blob, url })
    return () => URL.revokeObjectURL(url)
  }, [blob])
  return value && value.blob === blob ? value.url : undefined
}
