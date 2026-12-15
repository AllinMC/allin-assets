import { z } from 'zod'
import { sha256Schema, ulidSchema } from '../common'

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

/** 路径树查询参数（rev 缺省 = 最新修订；path 按目录 / 文件路径过滤） */
export const treeQuerySchema = z.object({
  rev: z.coerce.number().int().nonnegative().optional(),
  path: z.string().optional(),
})

/** 路径树响应 */
export const treeResponseSchema = z.object({
  revision: z.number().int().nonnegative(),
  entries: z.array(treeEntrySchema),
})
