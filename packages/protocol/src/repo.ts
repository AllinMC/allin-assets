import { z } from 'zod'
import { sha256Schema, slugSchema, ulidSchema } from './common'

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

/** 某个修订快照里的一条路径 */
export const treeEntrySchema = z.object({
  path: z.string().min(1),
  kind: z.literal('file'),
  sha256: sha256Schema,
  size: z.number().int().nonnegative(),
})

/** 修订（每仓库自增编号） */
export const revisionSchema = z.object({
  id: ulidSchema,
  repoId: ulidSchema,
  number: z.number().int().positive(),
  message: z.string(),
  authorId: ulidSchema,
  createdAt: z.string(),
})
