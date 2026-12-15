import { z } from 'zod'

/** 创建 CLI 个人访问令牌 */
export const createTokenRequestSchema = z.object({
  name: z.string().min(1).max(64),
  expiresAt: z.string().optional(),
})
