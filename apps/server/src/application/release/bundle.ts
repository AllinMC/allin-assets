import { createHash } from 'node:crypto'
import { Zip, ZipPassThrough, strToU8 } from 'fflate'
import { BUNDLE, InvalidRelease, type PlannedFile } from '@allin-assets/protocol'
import type { StorageDriver } from '../../infrastructure/storage'
import type { AppDb } from '../../infrastructure/db/client'
import { getObjectRecord } from '../object/object'

/** fflate 回调是同步的。每推送一块便让消费方排空输出，避免将整个仓库装入内存。 */
async function* encode(
  db: AppDb,
  storage: StorageDriver,
  orgId: string,
  files: PlannedFile[],
  pack?: { pack_format: number; description: string },
) {
  const chunks: Uint8Array[] = []
  const zip = new Zip((error, data) => {
    if (error) throw error
    chunks.push(data)
  })
  function entry(name: string) {
    const item = new ZipPassThrough(name)
    item.mtime = new Date(1980, 0, 1)
    zip.add(item)
    return item
  }
  try {
    const manifest = {
      recipe: BUNDLE,
      files: files.map(({ path, sha256, size }) => ({ path, sha256, size })),
    }
    if (pack) entry('pack.mcmeta').push(strToU8(JSON.stringify({ pack }) + '\n'), true)
    else entry('META-INF/allin-assets.json').push(strToU8(JSON.stringify(manifest) + '\n'), true)
    yield* chunks.splice(0)
    for (const file of files) {
      const record = getObjectRecord(db, orgId, file.sha256)
      if (!record || record.size !== file.size)
        throw new InvalidRelease('缺少对应对象：' + file.source)
      const input = await storage.get(record.storage)
      if (!input) throw new InvalidRelease('缺少原始文件：' + file.source)
      const output = entry(file.path)
      const hash = createHash('sha256')
      let size = 0
      const reader = input.getReader()
      try {
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          size += value.length
          if (size > file.size) throw new InvalidRelease('文件大小不符：' + file.source)
          hash.update(value)
          output.push(value)
          yield* chunks.splice(0)
        }
      } finally {
        await reader.cancel()
      }
      if (size !== file.size || hash.digest('hex') !== file.sha256)
        throw new InvalidRelease('文件摘要不符：' + file.source)
      output.push(new Uint8Array(), true)
      yield* chunks.splice(0)
    }
    zip.end()
    yield* chunks
  } finally {
    zip.terminate()
  }
}

export function bundleStream(...params: Parameters<typeof encode>) {
  const it = encode(...params)
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      const chunk = await it.next()
      if (chunk.done) controller.close()
      else controller.enqueue(chunk.value)
    },
    async cancel() {
      await it.return(undefined)
    },
  })
}
