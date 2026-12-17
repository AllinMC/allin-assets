/** 判断浏览器选择 / 拖入的文件是否为 ZIP 压缩包 */
export function isZipFile(file: File): boolean {
  return (
    /\.zip$/i.test(file.name) ||
    file.type === 'application/zip' ||
    file.type === 'application/x-zip-compressed'
  )
}

interface ZipEntry {
  path: string
  data: Uint8Array
}

function normalizeZipPath(raw: string): string {
  const parts: string[] = []
  for (const part of raw.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue
    if (part === '..' || part === '__MACOSX' || part === '.DS_Store') return ''
    parts.push(part)
  }
  return parts.join('/')
}

function findEocd(view: DataView): number {
  const min = Math.max(0, view.byteLength - 65557)
  for (let offset = view.byteLength - 22; offset >= min; offset -= 1) {
    if (view.getUint32(offset, true) === 0x06054b50) return offset
  }
  return -1
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  return copy.buffer
}

async function inflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('当前浏览器不支持解压 ZIP')
  }
  const stream = new Blob([toArrayBuffer(bytes)])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** 解压 ZIP（支持 stored / deflate），返回安全化后的文件条目 */
export async function readZipEntries(file: File): Promise<ZipEntry[]> {
  const buffer = await file.arrayBuffer()
  const view = new DataView(buffer)
  const eocd = findEocd(view)
  if (eocd < 0) throw new Error('不是有效的 ZIP 压缩包')
  const total = view.getUint16(eocd + 10, true)
  let offset = view.getUint32(eocd + 16, true)
  if (offset < 0 || offset >= view.byteLength) throw new Error('ZIP 目录偏移不合法')

  const entries: ZipEntry[] = []
  for (let index = 0; index < total; index += 1) {
    if (offset + 46 > view.byteLength || view.getUint32(offset, true) !== 0x02014b50) {
      throw new Error('ZIP 中央目录损坏')
    }
    const flags = view.getUint16(offset + 8, true)
    const method = view.getUint16(offset + 10, true)
    const compressedSize = view.getUint32(offset + 20, true)
    const uncompressedSize = view.getUint32(offset + 24, true)
    const nameLength = view.getUint16(offset + 28, true)
    const extraLength = view.getUint16(offset + 30, true)
    const commentLength = view.getUint16(offset + 32, true)
    const localOffset = view.getUint32(offset + 42, true)
    const rawName = new Uint8Array(buffer, offset + 46, nameLength)
    const rawPath = new TextDecoder('utf-8').decode(rawName)
    const nextOffset = offset + 46 + nameLength + extraLength + commentLength
    offset = nextOffset

    if (rawPath.endsWith('/') || flags & 0x1) continue
    const path = normalizeZipPath(rawPath)
    if (!path) continue
    if (compressedSize === 0) {
      entries.push({ path, data: new Uint8Array(0) })
      continue
    }
    if (localOffset + 30 > view.byteLength || view.getUint32(localOffset, true) !== 0x04034b50) {
      throw new Error(`ZIP 文件头损坏：${path}`)
    }
    const localNameLength = view.getUint16(localOffset + 26, true)
    const localExtraLength = view.getUint16(localOffset + 28, true)
    const dataStart = localOffset + 30 + localNameLength + localExtraLength
    if (dataStart + compressedSize > view.byteLength) {
      throw new Error(`ZIP 数据越界：${path}`)
    }
    const compressed = new Uint8Array(buffer, dataStart, compressedSize)
    let data: Uint8Array
    if (method === 0) {
      data = new Uint8Array(compressed)
    } else if (method === 8) {
      data = await inflateRaw(compressed)
    } else {
      throw new Error(`不支持的 ZIP 压缩方式：${method}`)
    }
    if (uncompressedSize !== data.byteLength) {
      throw new Error(`ZIP 条目大小不一致：${path}`)
    }
    entries.push({ path, data })
  }
  return entries
}

export async function readZipFiles(file: File): Promise<Array<{ path: string; file: File }>> {
  const entries = await readZipEntries(file)
  return entries.map((entry) => ({
    path: entry.path,
    file: new File([toArrayBuffer(entry.data)], entry.path.split('/').pop() || entry.path, {
      lastModified: file.lastModified,
    }),
  }))
}
