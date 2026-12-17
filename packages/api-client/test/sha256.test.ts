import { describe, expect, it } from 'bun:test'
import { sha256Hex, sha256HexFallback } from '../src/sha256'

const encoder = new TextEncoder()

function hexOf(text: string): string {
  return sha256HexFallback(encoder.encode(text))
}

describe('sha256Hex', () => {
  it('纯 JS 回退实现匹配标准测试向量', () => {
    expect(hexOf('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
    expect(hexOf('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(hexOf('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    )
  })

  it('非安全上下文（无 crypto.subtle）自动回退并不抛错', async () => {
    const original = globalThis.crypto
    Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true })
    try {
      const result = await sha256Hex(encoder.encode('texture.png').buffer as ArrayBuffer)
      expect(result).toHaveLength(64)
      expect(result).toBe(sha256HexFallback(encoder.encode('texture.png')))
    } finally {
      Object.defineProperty(globalThis, 'crypto', { value: original, configurable: true })
    }
  })

  it('Web Crypto 可用时走原生摘要路径', async () => {
    const result = await sha256Hex(encoder.encode('abc').buffer as ArrayBuffer)
    expect(result).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  })
})
