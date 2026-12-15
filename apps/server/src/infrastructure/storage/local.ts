import { randomBytes } from 'node:crypto'
import { mkdir, rename, unlink } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'
import type { ByteRange, StorageDriver, StorageStat } from './driver'

/** 本地磁盘存储驱动：对象落在 root 下的相对路径（key）上 */
export class LocalStorageDriver implements StorageDriver {
  readonly name = 'local'
  private readonly root: string

  constructor(root: string) {
    this.root = resolve(root)
  }

  /** 把 key 解析成 root 内的绝对路径（禁止逃出 root） */
  private resolveKey(key: string): string {
    const full = resolve(this.root, key)
    if (!full.startsWith(this.root + sep)) throw new Error(`非法存储 key：${key}`)
    return full
  }

  async put(key: string, data: Uint8Array | ReadableStream<Uint8Array>): Promise<void> {
    const target = this.resolveKey(key)
    await mkdir(dirname(target), { recursive: true })
    const temp = `${target}.${randomBytes(6).toString('hex')}.tmp`
    try {
      if (data instanceof Uint8Array) {
        await Bun.write(temp, data)
      } else {
        await writeStream(temp, data)
      }
      // 原子替换：半截写入不会污染目标对象
      await rename(temp, target)
    } catch (error) {
      await unlink(temp).catch(() => {})
      throw error
    }
  }

  async get(key: string, range?: ByteRange): Promise<ReadableStream<Uint8Array> | null> {
    const file = Bun.file(this.resolveKey(key))
    if (!(await file.exists())) return null
    if (!range) return file.stream()
    const end = Math.min(range.end + 1, file.size)
    if (range.start >= end)
      return new ReadableStream<Uint8Array>({ start: (controller) => controller.close() })
    return file.slice(range.start, end).stream()
  }

  async stat(key: string): Promise<StorageStat | null> {
    const file = Bun.file(this.resolveKey(key))
    if (!(await file.exists())) return null
    return { size: file.size }
  }

  async delete(key: string): Promise<void> {
    await unlink(this.resolveKey(key)).catch(() => {})
  }
}

/** 把 ReadableStream 写入文件（等待 FileSink 落盘） */
async function writeStream(path: string, stream: ReadableStream<Uint8Array>): Promise<void> {
  const sink = Bun.file(path).writer()
  const reader = stream.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value) await sink.write(value)
    }
    await sink.end()
  } catch (error) {
    try {
      await sink.end()
    } catch {
      // 流已中断，忽略关闭异常
    }
    throw error
  }
}
