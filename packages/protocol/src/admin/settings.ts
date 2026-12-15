import { z } from 'zod'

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
