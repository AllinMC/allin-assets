/** ULID 字符表（Crockford Base32，不含 I L O U） */
const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'

/** 生成 ULID 风格主键：10 位时间 + 16 位随机，共 26 位 */
export function newId(): string {
  let t = Date.now()
  let timePart = ''
  for (let i = 0; i < 10; i++) {
    timePart = CROCKFORD[t % 32]! + timePart
    t = Math.floor(t / 32)
  }

  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)

  let randomPart = ''
  for (let i = 0; i < 16; i++) {
    randomPart += CROCKFORD[bytes[i]! % 32]!
  }

  return timePart + randomPart
}
