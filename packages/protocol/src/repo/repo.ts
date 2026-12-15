import { z } from 'zod'
import { slugSchema, ulidSchema } from '../common'

/** 资产仓库（组织下的「项目库」） */
export const repoSchema = z.object({
  id: ulidSchema,
  orgId: ulidSchema,
  slug: slugSchema,
  name: z.string().min(1).max(128),
})

/** 创建仓库请求 */
export const createRepoRequestSchema = z.object({
  slug: slugSchema,
  name: z.string().min(1).max(128),
})
