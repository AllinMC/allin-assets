import { z } from 'zod'
import { ulidSchema } from '../common'
import { roleSchema } from '../auth'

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
