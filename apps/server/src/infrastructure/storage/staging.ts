import { createHash } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export interface StagedUpload {
  /** 暂存文件所在目录（清理时整目录删） */
  dir: string
  /** 暂存文件路径 */
  path: string
  /** 内容的 sha256（hex） */
  sha256: string
  /** 字节数 */
  size: number
}

/** 把上传流暂存为临时文件，同时计算 sha256 与字节数 */
export async function stageUploadStream(stream: ReadableStream<Uint8Array>): Promise<StagedUpload> {
  const dir = await mkdtemp(join(tmpdir(), 'allin-upload-'))
  const path = join(dir, 'blob')
  const hash = createHash('sha256')
  let size = 0
  const sink = Bun.file(path).writer()
  const reader = stream.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue
      hash.update(value)
      size += value.byteLength
      await sink.write(value)
    }
    await sink.end()
    return { dir, path, sha256: hash.digest('hex'), size }
  } catch (error) {
    await reader.cancel().catch(() => {})
    try {
      await sink.end()
    } catch {
      // 流已中断，忽略关闭异常
    }
    await rm(dir, { recursive: true, force: true }).catch(() => {})
    throw error
  }
}

/** 清理暂存文件 */
export async function cleanupStagedUpload(staged: StagedUpload): Promise<void> {
  await rm(staged.dir, { recursive: true, force: true }).catch(() => {})
}
