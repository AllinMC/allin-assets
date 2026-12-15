import { z } from 'zod'
import { slugSchema, ulidSchema } from '../common'

/** 组织（租户） */
export const orgSchema = z.object({
  id: ulidSchema,
  slug: slugSchema,
  name: z.string().min(1).max(128),
  /** 单对象大小上限（字节）；null = 不限 */
  quotaObjectSize: z.number().int().nonnegative().nullable(),
  /** 容量空间上限（字节）；null = 不限 */
  quotaStorage: z.number().int().nonnegative().nullable(),
})

/** 创建组织请求 */
export const createOrgRequestSchema = z.object({
  slug: slugSchema,
  name: z.string().min(1).max(128),
})
