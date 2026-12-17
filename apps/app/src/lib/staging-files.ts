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
 */
export async function importBrowserFiles(files: File[]): Promise<ImportFilesResult> {
  const inputs: Array<{ file: File; path: string; source: StagedAsset['source'] }> = []
  const failed: string[] = []
  for (const file of files) {
    if (!isZipFile(file)) {
      inputs.push({
        file,
        path: file.webkitRelativePath || file.name,
        source: file.webkitRelativePath ? 'folder' : 'file',
      })
      continue
    }
    try {
      const entries = await readZipFiles(file)
      for (const entry of entries)
        inputs.push({ file: entry.file, path: entry.path, source: 'zip' })
    } catch {
      failed.push(file.name)
    }
  }
  if (inputs.length > 0) staging.addRows(inputs)
  return { added: inputs.length, failed }
}
