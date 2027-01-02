import { describe, expect, it } from 'bun:test'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createStorageDriver } from '../src/infrastructure/storage'
import { LocalStorageDriver } from '../src/infrastructure/storage/local'
import { S3StorageDriver } from '../src/infrastructure/storage/s3'
import { loadConfig } from '../src/infrastructure/config'

async function readAll(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const chunks: Uint8Array[] = []
  for await (const chunk of stream) chunks.push(chunk)
  let total = 0
  for (const chunk of chunks) total += chunk.length
  const merged = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    merged.set(chunk, offset)
    offset += chunk.length
  }
  return merged
}

function bytes(text: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(text)
}

/** 内存版假 S3 服务：只实现对象 PUT / GET(含 Range) / HEAD / DELETE，供 S3 驱动集成测试 */
function startFakeS3() {
  const store = new Map<string, Uint8Array<ArrayBuffer>>()
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    async fetch(req) {
      const url = new URL(req.url)
      const key = decodeURIComponent(url.pathname)
      if (req.method === 'PUT') {
        store.set(key, new Uint8Array(await req.arrayBuffer()))
        return new Response(null, { status: 200, headers: { etag: '"fake"' } })
      }
      if (req.method === 'GET' || req.method === 'HEAD') {
        const data = store.get(key)
        if (!data) return new Response(null, { status: 404 })
        const headers = new Headers({
          'content-type': 'application/octet-stream',
          etag: '"fake"',
          'accept-ranges': 'bytes',
        })
        const rangeHeader = req.headers.get('range')
        if (rangeHeader) {
          const match = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader)
          if (!match) return new Response(null, { status: 416 })
          const start = Number(match[1])
          const end = match[2] ? Math.min(Number(match[2]), data.length - 1) : data.length - 1
          if (start >= data.length || end < start) return new Response(null, { status: 416 })
          const slice = data.slice(start, end + 1)
          headers.set('content-range', `bytes ${start}-${end}/${data.length}`)
          headers.set('content-length', String(slice.length))
          return new Response(req.method === 'HEAD' ? null : slice, { status: 206, headers })
        }
        headers.set('content-length', String(data.length))
        return new Response(req.method === 'HEAD' ? null : data, { status: 200, headers })
      }
      if (req.method === 'DELETE') {
        store.delete(key)
        return new Response(null, { status: 204 })
      }
      return new Response('not found', { status: 404 })
    },
  })
  return { server, store }
}

describe('本地存储驱动', () => {
  it('put / stat / get / Range / delete', async () => {
    const root = mkdtempSync(join(tmpdir(), 'allin-storage-test-'))
    const driver = new LocalStorageDriver(root)
    const key = 'orgs/org1/objects/ab/cd/abcdef'
    const data = bytes('hello allin')

    expect(await driver.stat(key)).toBeNull()
    await driver.put(key, data)
    expect(await driver.stat(key)).toEqual({ size: data.length })

    const full = await driver.get(key)
    expect(full).not.toBeNull()
    expect(await readAll(full!)).toEqual(data)

    const range = await driver.get(key, { start: 2, end: 5 })
    expect(await readAll(range!)).toEqual(data.slice(2, 6))

    await driver.delete(key)
    expect(await driver.get(key)).toBeNull()
    expect(await driver.stat(key)).toBeNull()
  })

  it('接受 ReadableStream 写入并拒绝逃出 root 的 key', async () => {
    const root = mkdtempSync(join(tmpdir(), 'allin-storage-test-'))
    const driver = new LocalStorageDriver(root)
    const data = bytes('streamed content')
    await driver.put('a/b/c', new Blob([data]).stream())
    const got = await driver.get('a/b/c')
    expect(await readAll(got!)).toEqual(data)

    await expect(driver.put('../escape', data)).rejects.toThrow('非法存储 key')
    await expect(driver.get('../escape')).rejects.toThrow('非法存储 key')
  })
})

describe('S3 兼容存储驱动', () => {
  it('对假 S3 服务走通 put / stat / get / Range / delete', async () => {
    const { server, store } = startFakeS3()
    try {
      const driver = new S3StorageDriver({
        endpoint: `http://127.0.0.1:${server.port}`,
        bucket: 'test-bucket',
        region: 'us-east-1',
        accessKeyId: 'test-key',
        secretAccessKey: 'test-secret',
      })
      const key = 'orgs/org1/objects/ab/cd/abcdef'
      const data = bytes('s3 compatible object')

      expect(await driver.stat(key)).toBeNull()
      await driver.put(key, data)
      expect(await driver.stat(key)).toEqual({ size: data.length })
      expect(store.size).toBe(1)

      const full = await driver.get(key)
      expect(full).not.toBeNull()
      expect(await readAll(full!)).toEqual(data)

      const range = await driver.get(key, { start: 3, end: 7 })
      expect(await readAll(range!)).toEqual(data.slice(3, 8))

      await driver.delete(key)
      expect(await driver.stat(key)).toBeNull()
      expect(await driver.get(key)).toBeNull()
    } finally {
      server.stop(true)
    }
  })
})

describe('存储配置', () => {
  it('默认 local 驱动，s3 缺少必需环境变量时报错', () => {
    const config = loadConfig({})
    expect(config.port).toBe(3000)
    expect(config.databasePath).toBe('./data/allin.db')
    expect(config.storage).toEqual({ driver: 'local', root: './data/objects' })

    expect(() => loadConfig({ STORAGE_DRIVER: 's3' })).toThrow('缺少环境变量')
    const s3 = loadConfig({
      STORAGE_DRIVER: 's3',
      S3_ENDPOINT: 'http://localhost:9000',
      S3_BUCKET: 'assets',
      S3_ACCESS_KEY: 'key',
      S3_SECRET_KEY: 'secret',
    })
    expect(s3.storage.driver).toBe('s3')
    expect(createStorageDriver(s3.storage).name).toBe('s3')
    expect(createStorageDriver(config.storage).name).toBe('local')
  })
})
