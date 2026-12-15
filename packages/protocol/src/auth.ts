import { z } from 'zod'
import { ulidSchema } from './common'

/** 组织内角色：owner / admin / reviewer / artist */
export const roleSchema = z.enum(['owner', 'admin', 'reviewer', 'artist'])
export type Role = z.infer<typeof roleSchema>

/** 注册请求（受管理端「公开注册」开关控制） */
export const registerRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  displayName: z.string().min(1).max(64),
})

/** 登录请求 */
export const loginRequestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

/** 用户信息（响应中不包含口令哈希） */
export const userSchema = z.object({
  id: ulidSchema,
  email: z.string().email(),
  displayName: z.string(),
})

/** 创建 CLI 个人访问令牌 */
export const createTokenRequestSchema = z.object({
  name: z.string().min(1).max(64),
  expiresAt: z.string().optional(),
})
