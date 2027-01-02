import { z } from 'zod'
import { sha256Schema, ulidSchema } from '../common'

/** 某个修订快照里的一条路径 */
export const treeEntrySchema = z.object({
  path: z.string().min(1),
  kind: z.literal('file'),
  modelFormat: z.literal('bbmodel').optional(),
  sha256: sha256Schema,
  size: z.number().int().nonnegative(),
  /** 文件首次出现的时间（删除后又创建会重新计算） */
  createdAt: z.string().optional(),
  /** 文件内容最后一次变更的时间 */
  modifiedAt: z.string().optional(),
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

/** 修订历史查询参数 */
export const logQuerySchema = z.object({
  limit: z.coerce.number().int().positive().max(200).optional(),
})

/** 差异查询参数（from / to 缺省时取相邻修订） */
export const diffQuerySchema = z.object({
  from: z.coerce.number().int().nonnegative().optional(),
  to: z.coerce.number().int().nonnegative().optional(),
})

/** 差异条目：路径 + 动作 + 前后对象引用 */
export const diffEntrySchema = z.object({
  path: z.string(),
  action: z.enum(['add', 'modify', 'delete']),
  before: z.object({ sha256: sha256Schema, size: z.number().int().nonnegative() }).nullable(),
  after: z.object({ sha256: sha256Schema, size: z.number().int().nonnegative() }).nullable(),
})

/** 两个修订间的差异响应 */
export const diffResponseSchema = z.object({
  from: z.number().int().nonnegative(),
  to: z.number().int().nonnegative(),
  entries: z.array(diffEntrySchema),
})
