import { expect, it } from 'bun:test'
import { readZipEntries } from '../src/lib/zip'

// 一个未压缩、只有 a.txt 的标准 ZIP。CRC-32 使用 123456789 的已知校验值。
function sample({ corrupt = false, encrypted = false, declared = 9 } = {}) {
  const file = new TextEncoder().encode('a.txt')
  const payload = new TextEncoder().encode('123456789')
  const central = 30 + file.length + payload.length
  const end = central + 46 + file.length
  const bytes = new Uint8Array(end + 22)
  const view = new DataView(bytes.buffer)
  const word = (at: number, n: number) => view.setUint16(at, n, true)
  const long = (at: number, n: number) => view.setUint32(at, n, true)
  long(0, 0x04034b50)
  word(4, 20)
  long(14, 0xcbf43926)
  long(18, payload.length)
  long(22, declared)
  word(26, file.length)
  bytes.set(file, 30)
  bytes.set(payload, 30 + file.length)
  if (corrupt) bytes[central - 1] = 0
  long(central, 0x02014b50)
  word(central + 4, 20)
  bytes.set(bytes.slice(4, 30), central + 6)
  if (encrypted) word(central + 8, 1)
  bytes.set(file, central + 46)
  long(end, 0x06054b50)
  word(end + 8, 1)
  word(end + 10, 1)
  long(end + 12, end - central)
  long(end + 16, central)
  return new File([bytes], 'test.zip')
}
it('ZIP 导入核对内容，拒绝长度相同但字节损坏的文件', async () => {
  const [entry] = await readZipEntries(sample())
  expect(entry?.path).toBe('a.txt')
  expect(new TextDecoder().decode(entry?.data)).toBe('123456789')
  await expect(readZipEntries(sample({ corrupt: true }))).rejects.toThrow('CRC')
})
it('ZIP 导入拒绝加密条目，不静默丢弃文件', async () => {
  await expect(readZipEntries(sample({ encrypted: true }))).rejects.toThrow('加密')
})
it('ZIP 解压前检查暂存总量上限', async () => {
  await expect(readZipEntries(sample({ declared: 1024 ** 3 + 1 }))).rejects.toThrow('1 GiB')
})
