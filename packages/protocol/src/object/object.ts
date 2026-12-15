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

/** 对象传输地址（相对 API 基路径的 href） */
export const objectBatchActionSchema = z.object({
  href: z.string(),
})

/** batch 结果条目：无需传输时 actions 为空对象；失败原因放在 error */
export const objectBatchResultSchema = z.object({
  sha256: sha256Schema,
  size: z.number().int().nonnegative(),
  actions: z.object({
    upload: objectBatchActionSchema.optional(),
    download: objectBatchActionSchema.optional(),
  }),
  error: z.object({ code: z.string(), message: z.string() }).optional(),
})

/** 对象传输 batch 响应 */
export const objectBatchResponseSchema = z.object({
  objects: z.array(objectBatchResultSchema),
})

/** 单个对象的信息（上传 / 下载响应用） */
export const objectInfoSchema = z.object({
  sha256: sha256Schema,
  size: z.number().int().nonnegative(),
})
