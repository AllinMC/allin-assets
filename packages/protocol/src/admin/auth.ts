import { z } from 'zod'

/** 管理端登录请求（管理端是独立用户体系） */
export const adminLoginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

/** 管理端一次性引导请求 */
export const adminBootstrapRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  displayName: z.string().min(1).max(64).optional(),
})
