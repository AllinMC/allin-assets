import { z } from 'zod'
import { sha256Schema } from '../common'

/** 对象传输操作：upload / download */
export const objectBatchOperationSchema = z.enum(['upload', 'download'])

/** 对象引用（内容寻址：sha256 + 字节数） */
export const objectRefSchema = z.object({
  sha256: sha256Schema,
  size: z.number().int().nonnegative(),
})

/** 对象传输 batch 请求（对齐 LFS batch 语义） */
export const objectBatchRequestSchema = z.object({
  operation: objectBatchOperationSchema,
  objects: z.array(objectRefSchema).min(1),
})
