import { describe, expect, it } from 'bun:test'
import { orgSchema, sha256Schema, slugSchema, ulidSchema } from '../src'

describe('protocol common 校验', () => {
  it('合法的 org slug 通过校验', () => {
    expect(slugSchema.safeParse('allinmc').success).toBe(true)
  })

  it('含大写的 slug 被拒绝', () => {
    expect(slugSchema.safeParse('AllinMC').success).toBe(false)
  })

  it('合法的 ULID 通过校验', () => {
    expect(ulidSchema.safeParse('01ARZ3NDEKTSV4RRFFQ69G5FAV').success).toBe(true)
  })

  it('过短的 sha256 被拒绝', () => {
    expect(sha256Schema.safeParse('abc').success).toBe(false)
  })
})

describe('protocol org schema', () => {
  it('配额为 null 表示不限', () => {
    const result = orgSchema.safeParse({
      id: '01ARZ3NDEKTSV4RRFFQ69G5FAV',
      slug: 'allinmc',
      name: 'AllinMC',
      quotaObjectSize: null,
      quotaStorage: null,
    })
    expect(result.success).toBe(true)
  })
})
