import { detectBlockbench } from '@allin-assets/protocol'
import { modelObjects } from '../../infrastructure/db/schema'
import { objectStorageKey } from '../../domain/object/key'
import { exceedsObjectSizeQuota, exceedsStorageQuota } from '../../domain/org/quota'
import type { AppDb } from '../../infrastructure/db/client'
import type { StorageDriver } from '../../infrastructure/storage/driver'
import {
  cleanupStagedUpload,
  stageUploadStream,
  type StagedUpload,
} from '../../infrastructure/storage/staging'
import { commitObject, getObjectRecord, getOrgObjectUsage, type QuotaOrg } from './object'

export type UploadResult =
  | { status: 'stored' | 'dedup'; sha256: string; size: number }
  | { status: 'sha-mismatch' }
  | { status: 'quota-object' | 'quota-storage' }

/**
 * 上传对象：流式暂存并算 sha256 → 校验摘要 → 配额预检 → 写存储 → 登记。
 * 存储层写入同 key 是原子的；内容寻址下 key 由 sha256 决定。
 */
export async function uploadObject(
  db: AppDb,
  storage: StorageDriver,
  org: QuotaOrg,
  input: { sha256: string; stream: ReadableStream<Uint8Array> },
): Promise<UploadResult> {
  const staged = await stageUploadStream(input.stream)
  try {
    if (staged.sha256 !== input.sha256) return { status: 'sha-mismatch' }

    const result = await storeStaged(db, storage, org, staged)
    if (
      (result.status === 'stored' || result.status === 'dedup') &&
      (await detectBlockbench(Bun.file(staged.path)))
    ) {
      db.insert(modelObjects)
        .values({ orgId: org.id, sha256: staged.sha256 })
        .onConflictDoNothing()
        .run()
    }
    return result
  } finally {
    await cleanupStagedUpload(staged)
  }
}

/** 暂存文件由调用方清理，摘要来自 stageUploadStream。 */
export async function storeStaged(
  db: AppDb,
  storage: StorageDriver,
  org: QuotaOrg,
  staged: StagedUpload,
): Promise<Exclude<UploadResult, { status: 'sha-mismatch' }>> {
  // 预检（避免白写存储）；权威校验在 commitObject 内
  if (exceedsObjectSizeQuota(staged.size, org.quotaObjectSize)) return { status: 'quota-object' }
  if (exceedsStorageQuota(getOrgObjectUsage(db, org.id), staged.size, org.quotaStorage)) {
    return { status: 'quota-storage' }
  }

  const key = objectStorageKey(org.id, staged.sha256)
  await storage.put(key, Bun.file(staged.path).stream())

  const committed = commitObject(db, org, {
    sha256: staged.sha256,
    size: staged.size,
    storageKey: key,
  })
  if (committed.status === 'quota-object' || committed.status === 'quota-storage') {
    // 权威校验失败：若对象行仍不存在（没被并发请求登记），回收刚写入的字节
    if (!getObjectRecord(db, org.id, staged.sha256)) await storage.delete(key).catch(() => {})
    return { status: committed.status }
  }
  return { status: committed.status, sha256: committed.sha256, size: committed.size }
}
