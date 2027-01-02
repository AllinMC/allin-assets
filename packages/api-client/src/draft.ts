import type { DraftManifest } from '@allin-assets/protocol'
import { ApiError, createRequester, type Transport } from './http'

export class DraftConflict extends Error {}
type Snapshot = { key: string; draft: DraftManifest | null }
type Attachment = DraftManifest['batches'][number]['rows'][number]['file']

export async function getDraft(send: Transport, path: string, key: string) {
  const result = await createRequester(send)<Snapshot>(path)
  if (result?.key !== key || (result.draft && result.draft.key !== key))
    throw Error('账号或仓库已变化，请重新登录')
  return result
}

export async function readDraftFile(send: Transport, path: string, file: Attachment) {
  if (!file.blob || !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(file.blob)) throw Error('缺少暂存文件标识')
  const res = await send(path + '/files/' + file.blob, { cache: 'no-store' })
  if (!res.ok) throw new ApiError(res.status, 'DRAFT_FILE', '暂存文件已变动或不可访问，请重新加载')
  const data = await res.blob()
  if (data.size !== file.size) throw Error('文件下载不完整，请重试')
  return data
}

/** 清单后仅附加缺少 blob 引用的内容，顺序与清单一致。 */
export async function putDraft(
  send: Transport,
  path: string,
  manifest: DraftManifest,
  parts: Blob[],
) {
  const added = manifest.batches.flatMap((b) => b.rows.filter((r) => !r.file.blob))
  if (added.length !== parts.length || added.some((r, i) => r.file.size !== parts[i]?.size))
    throw Error('暂存附件不完整')
  const json = new Blob([JSON.stringify(manifest)])
  const response = await send(path, {
    method: 'PUT',
    headers: { 'X-Draft-Bytes': String(json.size) },
    body: new Blob([json, ...parts], { type: 'application/octet-stream' }),
  })
  const result = (await response.json().catch(() => null)) as {
    draft?: DraftManifest
    error?: { message?: string; code?: string }
  } | null
  if (response.status === 409)
    throw new DraftConflict('其他窗口已更新暂存区，请保留本地副本后重新加载')
  if (!response.ok)
    throw new ApiError(
      response.status,
      result?.error?.code ?? 'DRAFT_FAILED',
      result?.error?.message ?? '保存失败',
    )
  const draft = result?.draft
  if (
    !draft ||
    draft.key !== manifest.key ||
    draft.writeId !== manifest.writeId ||
    draft.version !== manifest.version + 1
  )
    throw Error('服务器未确认保存，请检查网络后重试')
  if (
    !Array.isArray(draft.batches) ||
    draft.batches.length !== manifest.batches.length ||
    manifest.batches.some((batch, index) => {
      const saved = draft.batches[index]
      return (
        saved?.id !== batch.id ||
        saved.rows?.length !== batch.rows.length ||
        batch.rows.some((row, i) => {
          const actual = saved.rows[i]
          return (
            actual?.id !== row.id ||
            actual.path !== row.path ||
            actual.file?.size !== row.file.size ||
            !actual.file.blob ||
            (row.file.blob && row.file.blob !== actual.file.blob)
          )
        })
      )
    })
  )
    throw Error('服务器确认的文件与当前修改列表不符')
  return draft
}
