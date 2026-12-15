import type { ByteRange, StorageDriver, StorageStat } from './driver'

export interface S3StorageOptions {
  endpoint: string
  bucket: string
  region: string
  accessKeyId: string
  secretAccessKey: string
}

/** S3 兼容存储驱动（Bun 内置 S3Client；可用于 R2 / MinIO / AWS 等） */
export class S3StorageDriver implements StorageDriver {
  readonly name = 's3'
  private readonly client: InstanceType<typeof Bun.S3Client>

  constructor(options: S3StorageOptions) {
    this.client = new Bun.S3Client({
      endpoint: options.endpoint,
      bucket: options.bucket,
      region: options.region,
      accessKeyId: options.accessKeyId,
      secretAccessKey: options.secretAccessKey,
      virtualHostedStyle: false,
    })
  }

  async put(key: string, data: Uint8Array | ReadableStream<Uint8Array>): Promise<void> {
    if (data instanceof Uint8Array) {
      await this.client.write(key, data)
      return
    }
    await this.client.write(key, new Response(data))
  }

  async get(key: string, range?: ByteRange): Promise<ReadableStream<Uint8Array> | null> {
    const file = this.client.file(key)
    if (!(await file.exists())) return null
    if (!range) return file.stream()
    return file.slice(range.start, range.end + 1).stream()
  }

  async stat(key: string): Promise<StorageStat | null> {
    const file = this.client.file(key)
    if (!(await file.exists())) return null
    const stats = await file.stat()
    return { size: stats.size }
  }

  async delete(key: string): Promise<void> {
    await this.client.delete(key)
  }
}
