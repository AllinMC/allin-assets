import { z } from 'zod'
export * from './textures'
import { isoTimeSchema, sha256Schema, ulidSchema } from '../common'

export const releaseVersionSchema = z
  .string()
  .max(48)
  .regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/, '请输入正式版本号，如 1.0.0')
export const publishReleaseSchema = z
  .object({
    version: releaseVersionSchema,
    revision: z.number().int().positive(),
  })
  .strict()
export const releaseSchema = publishReleaseSchema.extend({
  recipe: z.literal('minecraft-textures-v1'),
  sha256: sha256Schema,
  size: z.number().int().positive(),
  files: z.number().int().positive(),
  createdBy: ulidSchema,
  createdAt: isoTimeSchema,
  downloadPath: z.string(),
  group: z.string(),
  artifact: z.string(),
})
export const buildTokenRequestSchema = z
  .object({
    name: z.string().trim().min(1).max(64),
    days: z.number().int().min(1).max(90),
  })
  .strict()
export type ReleaseInfo = z.infer<typeof releaseSchema>
export type PublishRelease = z.infer<typeof publishReleaseSchema>
export type BuildTokenRequest = z.infer<typeof buildTokenRequestSchema>

/** Web 与 CLI 导出完全一致的 Gradle 锁文件，不含地址与凭据。 */
export function releaseLockText(release: ReleaseInfo): string {
  const keys = ['group', 'artifact', 'version', 'revision', 'recipe', 'sha256'] as const
  return keys.map((key) => key + '=' + release[key]).join('\n') + '\n'
}
