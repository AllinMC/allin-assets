import type { ByteRange } from '../../infrastructure/storage/driver'

/**
 * 解析单段 HTTP Range 头（bytes=start-end / bytes=start- / bytes=-suffix）。
 * 返回闭区间；无法满足（应回 416）返回 'invalid'。
 */
export function parseByteRange(header: string, total: number): ByteRange | 'invalid' {
  if (!header.startsWith('bytes=')) return 'invalid'
  const spec = header.slice('bytes='.length).trim()
  if (!spec || spec.includes(',')) return 'invalid'

  const index = spec.indexOf('-')
  if (index < 0) return 'invalid'
  const startText = spec.slice(0, index).trim()
  const endText = spec.slice(index + 1).trim()
  if (total === 0) return 'invalid'

  // 后缀范围：最后 N 字节
  if (startText === '') {
    const suffix = Number(endText)
    if (!Number.isInteger(suffix) || suffix <= 0) return 'invalid'
    return { start: Math.max(0, total - suffix), end: total - 1 }
  }

  const start = Number(startText)
  if (!Number.isInteger(start) || start < 0) return 'invalid'
  if (start >= total) return 'invalid'

  let end = endText === '' ? total - 1 : Number(endText)
  if (!Number.isInteger(end) || end < start) return 'invalid'
  end = Math.min(end, total - 1)
  return { start, end }
}
