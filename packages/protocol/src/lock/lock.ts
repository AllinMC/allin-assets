import { z } from 'zod'
import { ulidSchema } from '../common'

/** 文件锁（路径级独占锁） */
export const lockSchema = z.object({
  id: ulidSchema,
  repoId: ulidSchema,
  path: z.string().min(1),
  holderId: ulidSchema,
  expiresAt: z.string(),
})

/** 加锁请求 */
export const createLockRequestSchema = z.object({
  path: z.string().min(1),
})

/** 加锁响应 */
export const createLockResponseSchema = z.object({
  lock: lockSchema,
})
