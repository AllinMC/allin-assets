import { z } from 'zod'
import { roleSchema } from './auth'
import { slugSchema, ulidSchema } from './common'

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

/** 组织成员（用户 + 组织内角色） */
export const orgMemberSchema = z.object({
  userId: ulidSchema,
  role: roleSchema,
})

/** 添加组织成员请求（按 email 或 userId 二选一） */
export const addOrgMemberRequestSchema = z.object({
  email: z.string().email().optional(),
  userId: ulidSchema.optional(),
  role: roleSchema,
})

/** 修改组织成员角色请求 */
export const patchOrgMemberRequestSchema = z.object({
  role: roleSchema,
})
