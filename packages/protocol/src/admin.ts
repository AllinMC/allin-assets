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

/** 平台配置（注册开关、默认组织配额） */
export const platformSettingsSchema = z.object({
  registrationEnabled: z.boolean(),
  defaultQuotaObjectSize: z.number().int().nonnegative().nullable(),
  defaultQuotaStorage: z.number().int().nonnegative().nullable(),
})

/** 修改平台配置请求（字段均可选） */
export const patchPlatformSettingsRequestSchema = z.object({
  registrationEnabled: z.boolean().optional(),
  defaultQuotaObjectSize: z.number().int().nonnegative().nullable().optional(),
  defaultQuotaStorage: z.number().int().nonnegative().nullable().optional(),
})
