/** 单对象大小是否超出上限（limit = null 表示不限） */
export function exceedsObjectSizeQuota(size: number, limit: number | null): boolean {
  return limit !== null && size > limit
}

/** 再写入 size 字节后是否超出容量空间配额（limit = null 表示不限） */
export function exceedsStorageQuota(
  usedBytes: number,
  incomingBytes: number,
  limit: number | null,
): boolean {
  return limit !== null && usedBytes + incomingBytes > limit
}
