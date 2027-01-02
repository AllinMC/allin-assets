import { z } from 'zod'
export * from './textures'
export * from './bundle'
import { BUNDLE, bundleRulesSchema } from './bundle'
import { isoTimeSchema, sha256Schema, ulidSchema } from '../common'

export const releaseVersionSchema = z
  .string()
  .max(48)
  .regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/, '请输入正式版本号，如 1.0.0')
export const publishReleaseSchema = z
  .object({
    version: releaseVersionSchema,
    revision: z.number().int().positive(),
    rules: bundleRulesSchema.optional(),
  })
  .strict()
export const releaseSchema = publishReleaseSchema.extend({
  recipe: z.enum(['minecraft-textures-v1', BUNDLE]),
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

/** 多仓库使用由坐标推导的稳定别名，添加另一个仓库不会改变已有密钥名称。 */
export function releaseAlias(release: ReleaseInfo) {
  const org = release.group.split('.').at(-1)!
  return (org + '__' + release.artifact).replaceAll('-', '_').toUpperCase()
}

export function multiReleaseLockText(releases: ReleaseInfo[]) {
  const seen = new Set<string>()
  const pins = releases.map((release) => {
    const id = releaseAlias(release)
    if (seen.has(id)) throw new Error('仓库重复或密钥名称冲突：' + id)
    seen.add(id)
    return releaseLockText(release)
      .trimEnd()
      .split('\n')
      .map((line) => id + '.' + line)
      .join('\n')
  })
  if (!pins.length) throw new Error('至少选择一个仓库')
  return 'repositories=' + [...seen].join(',') + '\n' + pins.join('\n') + '\n'
}
