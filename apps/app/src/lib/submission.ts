import { reserveDraft } from './draft-session'
import { api, sha256Hex, type Submission, type SubmissionChange } from '@allin-assets/api-client'
import type { StagedAsset } from '@/lib/staging'

/** 校验暂存区路径：空路径 / 绝对路径 / 目录路径 / .. / 反斜杠 / 重复路径均拒绝 */
export function validateStagedRows(rows: StagedAsset[]): string | null {
  if (rows.length === 0) return '请先向暂存区添加素材'
  const seen = new Set<string>()
  for (const row of rows) {
    const path = row.path.trim()
    if (
      !path ||
      path.startsWith('/') ||
      path.endsWith('/') ||
      path.includes('..') ||
      path.includes('\\')
    ) {
      return `非法路径：${row.path || '（空）'}`
    }
    if (seen.has(path)) return `路径重复：${path}`
    seen.add(path)
  }
  return null
}

/**
 * 把当前暂存区的素材提交为审批单：
 * 浏览器内计算 sha256 → 对象批量协商 → 新对象逐个 PUT → 创建审批单（基线为当前主线修订）。
 */
export async function submitStagedRows({
  org,
  repo,
  title,
  description,
  latestRevision,
  existingPaths,
  rows,
}: {
  org: string
  repo: string
  title: string
  description?: string
  latestRevision: number
  existingPaths: Set<string>
  rows: StagedAsset[]
}): Promise<{ submission: Submission }> {
  await reserveDraft()
  if (rows.some((r) => r.editBase)) {
    const snapshot = await api.tree(org, repo, latestRevision)
    const entries = new Map(snapshot.entries.map((e) => [e.path, e.sha256]))
    for (const row of rows) {
      if (!row.editBase) continue
      const path = row.path.trim()
      const expected = path === row.editBase.path ? row.editBase.sha256 : null
      if ((entries.get(path) ?? null) !== expected)
        throw new Error('目标文件已存在或内容已改变，请核对后另存：' + path)
    }
  }
  const prepared = []
  for (const row of rows) {
    const path = row.path.trim()
    const buffer = await row.file.arrayBuffer()
    const sha256 = await sha256Hex(buffer)
    prepared.push({ file: row.file, path, sha256 })
  }
  const batch = await api.objectsBatch(org, repo, {
    operation: 'upload',
    objects: prepared.map((item) => ({ sha256: item.sha256, size: item.file.size })),
  })
  const needUpload = new Set(
    batch.objects.filter((item) => item.actions.upload).map((item) => item.sha256),
  )
  const changes: SubmissionChange[] = []
  const uploaded = new Set<string>()
  for (const item of prepared) {
    if (needUpload.has(item.sha256) && !uploaded.has(item.sha256)) {
      uploaded.add(item.sha256)
      await api.uploadObject(org, repo, item.sha256, new Uint8Array(await item.file.arrayBuffer()))
    }
    changes.push({
      path: item.path,
      action: existingPaths.has(item.path) ? 'modify' : 'add',
      sha256: item.sha256,
    })
  }
  return api.createSubmission(org, repo, {
    title,
    description,
    baseRevision: latestRevision,
    changes,
  })
}
