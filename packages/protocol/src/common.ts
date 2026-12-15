import { z } from 'zod'

/** 实体主键：ULID 字符串（26 位，Crockford Base32） */
export const ulidSchema = z.string().regex(/^[0-9A-HJKMNP-TV-Z]{26}$/, '需要是 ULID 字符串')

/** 组织 / 仓库的 slug：小写字母、数字与连字符，2~32 位 */
export const slugSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{1,31}$/, '需要是合法 slug（小写字母 / 数字 / 连字符）')

/** 对象摘要：sha256 十六进制（64 位） */
export const sha256Schema = z.string().regex(/^[0-9a-f]{64}$/, '需要是 sha256 十六进制摘要')

/** ISO 8601 UTC 时间字符串 */
export const isoTimeSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?Z$/, '需要是 ISO 8601 UTC 时间')
