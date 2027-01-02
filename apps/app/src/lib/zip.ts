/** 判断浏览器选择 / 拖入的文件是否为 ZIP 压缩包 */
export function isZipFile(file: File): boolean {
  return (
    /\.zip$/i.test(file.name) ||
    file.type === 'application/zip' ||
    file.type === 'application/x-zip-compressed'
  )
}

// 与服务端草稿上限保持一致，限制的是实际解压后的数据量。
const MAX_BYTES = 1024 ** 3
const MAX_FILES = 32768
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0)
  return n
})
function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (let i = 0; i < data.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ data[i]!) & 255]!
  return (crc ^ 0xffffffff) >>> 0
}

interface ZipEntry {
  path: string
  data: Uint8Array<ArrayBuffer>
}

function normalizeZipPath(raw: string): string {
  if (/^(?:[\\/]|[a-z]:)/i.test(raw)) throw Error('ZIP 文件路径必须是相对路径')
  const parts: string[] = []
  for (const part of raw.replace(/\\/g, '/').split('/')) {
    if (!part || part === '.') continue
    if (part === '..') throw Error('ZIP 文件路径不能包含上级目录')
    if (part === '__MACOSX' || part === '.DS_Store') return ''
    parts.push(part)
  }
  return parts.join('/')
}

function findEocd(view: DataView): number {
  const min = Math.max(0, view.byteLength - 65557)
  for (let offset = view.byteLength - 22; offset >= min; offset -= 1) {
    if (
      view.getUint32(offset, true) === 0x06054b50 &&
      offset + 22 + view.getUint16(offset + 20, true) === view.byteLength
    )
      return offset
  }
  return -1
}

async function inflateRaw(blob: Blob, expected: number): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof DecompressionStream === 'undefined') throw Error('当前浏览器不支持解压 ZIP')
  const reader = blob.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  const chunks: Uint8Array<ArrayBuffer>[] = []
  let size = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > expected) throw Error('ZIP 条目大小不一致')
      chunks.push(value)
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const chunk of chunks) {
    out.set(chunk, at)
    at += chunk.length
  }
  return out
}

/** 解压 ZIP（支持 stored / deflate），返回安全化后的文件条目 */
async function* unzip(file: File): AsyncGenerator<ZipEntry> {
  // 先读末尾目录定位信息，后续按条目切片，避免把整个 ZIP 和解压结果各常驻一份。
  const tailStart = Math.max(0, file.size - 65557)
  const buffer = await file.slice(tailStart).arrayBuffer()
  const view = new DataView(buffer)
  const eocd = findEocd(view)
  if (eocd < 0) throw new Error('不是有效的 ZIP 压缩包')
  const total = view.getUint16(eocd + 10, true)
  const directorySize = view.getUint32(eocd + 12, true)
  const directoryStart = view.getUint32(eocd + 16, true)
  if (
    view.getUint16(eocd + 4, true) ||
    view.getUint16(eocd + 6, true) ||
    view.getUint16(eocd + 8, true) !== total
  )
    throw Error('不支持分卷 ZIP')
  if (directoryStart + directorySize > tailStart + eocd || directorySize > 16 * 1024 ** 2)
    throw Error('ZIP 目录偏移或大小不合法')
  const directory = await file.slice(directoryStart, directoryStart + directorySize).arrayBuffer()
  const central = new DataView(directory)
  let offset = 0,
    bytes = 0
  let count = 0
  for (let index = 0; index < total; index += 1) {
    if (offset + 46 > central.byteLength || central.getUint32(offset, true) !== 0x02014b50) {
      throw new Error('ZIP 中央目录损坏')
    }
    const flags = central.getUint16(offset + 8, true)
    const checksum = central.getUint32(offset + 16, true)
    const method = central.getUint16(offset + 10, true)
    const compressedSize = central.getUint32(offset + 20, true)
    const uncompressedSize = central.getUint32(offset + 24, true)
    const nameLength = central.getUint16(offset + 28, true)
    const extraLength = central.getUint16(offset + 30, true)
    const commentLength = central.getUint16(offset + 32, true)
    const localOffset = central.getUint32(offset + 42, true)
    if (offset + 46 + nameLength > directorySize) throw Error('ZIP 文件名越界')
    const rawName = new Uint8Array(directory, offset + 46, nameLength)
    const rawPath = new TextDecoder('utf-8').decode(rawName)
    const nextOffset = offset + 46 + nameLength + extraLength + commentLength
    offset = nextOffset

    if (offset > directorySize) throw Error('ZIP 中央目录损坏')
    if (flags & 1) throw Error('不支持加密 ZIP')
    if (rawPath.endsWith('/')) continue
    const path = normalizeZipPath(rawPath)
    if (!path) continue
    if (++count > MAX_FILES) throw Error('ZIP 最多 32768 个文件')
    bytes += uncompressedSize
    if (bytes > MAX_BYTES) throw Error('ZIP 解压后不能超过 1 GiB')
    if (localOffset + 30 > directoryStart) throw Error('ZIP 本地文件头越界')
    const local = new DataView(await file.slice(localOffset, localOffset + 30).arrayBuffer())
    if (
      local.getUint32(0, true) !== 0x04034b50 ||
      local.getUint16(8, true) !== method ||
      local.getUint16(6, true) & 1
    )
      throw Error('ZIP 本地文件头损坏')
    const dataStart = localOffset + 30 + local.getUint16(26, true) + local.getUint16(28, true)
    if (dataStart + compressedSize > directoryStart) throw Error('ZIP 数据越界')
    const blob = file.slice(dataStart, dataStart + compressedSize)
    let data: Uint8Array<ArrayBuffer>
    if (method === 0) {
      if (compressedSize !== uncompressedSize) throw Error('ZIP 条目大小不一致')
      data = new Uint8Array(await blob.arrayBuffer())
    } else if (method === 8) {
      data = await inflateRaw(blob, uncompressedSize)
    } else throw Error('不支持的 ZIP 压缩方式')
    if (data.length !== uncompressedSize) throw Error('ZIP 条目大小不一致')
    if (crc32(data) !== checksum) throw Error('ZIP 文件 CRC 校验失败')
    yield { path, data }
  }
  if (offset !== directorySize) throw Error('ZIP 中央目录不完整')
}

export async function readZipEntries(file: File): Promise<ZipEntry[]> {
  const entries: ZipEntry[] = []
  for await (const entry of unzip(file)) entries.push(entry)
  return entries
}

export async function readZipFiles(file: File): Promise<Array<{ path: string; file: File }>> {
  const entries = []
  for await (const { path, data } of unzip(file)) {
    entries.push({
      path,
      file: new File([data], path.split('/').pop() || path, { lastModified: file.lastModified }),
    })
  }
  return entries
}
