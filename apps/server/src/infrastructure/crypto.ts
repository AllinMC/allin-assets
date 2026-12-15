import { createHash, randomBytes } from 'node:crypto'

/** 生成随机令牌（hex 字符串） */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('hex')
}

/** 计算 sha256 十六进制摘要（存会话 / 令牌哈希用） */
export function sha256Hex(input: string): string {
  return createHash('sha256').update(input).digest('hex')
}
