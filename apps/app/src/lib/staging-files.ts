import { detectBlockbench } from '@allin-assets/api-client'
import { staging, type StagedAsset } from '@/lib/staging'
import { isZipFile, readZipFiles } from '@/lib/zip'

export interface ImportFilesResult {
  added: number
  failed: string[]
}

/**
 * 把文件 / 文件夹 / ZIP 压缩包加入暂存区：
 * - 文件夹通过 webkitRelativePath 保留相对路径
 * - ZIP 自动解压成多条暂存素材（解压失败会记入 failed）
 * - baseDir 表示当前浏览目录，新素材的目标路径会自动落在该目录下
 */
export async function importBrowserFiles(
  files: File[],
  options?: { baseDir?: string },
): Promise<ImportFilesResult> {
  const scope = staging.scope()
  const target = staging.getSnapshot().activeBatchId
  const baseDir = (options?.baseDir ?? '').trim().replace(/^\/+|\/+$/g, '')
  const withBase = (path: string) => {
    const clean = path.replace(/^\/+/, '')
    return baseDir ? `${baseDir}/${clean}` : clean
  }
  const inputs: Array<{
    file: File
    path: string
    source: StagedAsset['source']
    modelFormat?: 'bbmodel'
  }> = []
  const failed: string[] = []
  for (const file of files) {
    if (!isZipFile(file)) {
      inputs.push({
        file,
        path: withBase(file.webkitRelativePath || file.name),
        source: file.webkitRelativePath ? 'folder' : 'file',
      })
      continue
    }
    try {
      const entries = await readZipFiles(file)
      for (const entry of entries)
        inputs.push({ file: entry.file, path: withBase(entry.path), source: 'zip' })
    } catch {
      failed.push(file.name)
    }
  }
  for (const row of inputs) {
    if (/\.json$/i.test(row.path) && (await detectBlockbench(row.file))) row.modelFormat = 'bbmodel'
  }
  if (
    staging.scope() !== scope ||
    (target && !staging.getSnapshot().batches.some((b) => b.id === target))
  )
    return { added: 0, failed: files.map((f) => f.name) }
  if (inputs.length > 0) staging.addRows(inputs, target ?? undefined)
  return { added: inputs.length, failed }
}
