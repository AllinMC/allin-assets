import { z } from 'zod'
import { sha256Schema, slugSchema, ulidSchema } from './common'
import { bundleRuleSchema } from './release/bundle'

const id = z.string().min(1).max(128)
const draftItem = z.object({
  modelFormat: z.literal('bbmodel').optional(),
  id,
  path: z.string().max(2048),
  source: z.enum(['file', 'zip', 'folder']),
  editBase: z.object({ path: z.string().max(2048), sha256: sha256Schema.nullable() }).optional(),
  file: z.object({
    name: z.string().max(512),
    size: z.number().int().nonnegative(),
    type: z.string().max(255),
    lastModified: z.number().int(),
    blob: ulidSchema.optional(),
  }),
})
export const draftSchema = z
  .object({
    key: id,
    version: z.number().int().nonnegative(),
    writeId: z.string().uuid(),
    activeBatchId: id.nullable(),
    batches: z
      .array(
        z.object({
          id,
          name: z.string().max(256),
          createdAt: z.number().int(),
          title: z.string().max(2048).optional(),
          description: z.string().max(65536).optional(),
          rows: z.array(draftItem).max(32768),
        }),
      )
      .max(256),
  })
  .refine((d) => {
    const ids = d.batches.map((b) => b.id),
      rows = d.batches.flatMap((b) => b.rows.map((r) => r.id))
    return (
      (d.activeBatchId === null || ids.includes(d.activeBatchId)) &&
      new Set(ids).size === ids.length &&
      new Set(rows).size === rows.length &&
      rows.length <= 32768
    )
  })
export type DraftManifest = z.infer<typeof draftSchema>
export const productSpecSchema = z.object({
  name: z.string().trim().min(1).max(80),
  slug: slugSchema,
  packFormat: z.number().int().positive().max(9999).nullable(),
  rules: z
    .array(bundleRuleSchema.extend({ repo: slugSchema, revision: z.number().int().positive() }))
    .min(1)
    .max(64),
})
export type ProductSpec = z.infer<typeof productSpecSchema>
export type ProductVersion = {
  version: string
  files: number
  size: number
  sha256: string
  createdAt: string
  spec: ProductSpec
}
export type Product = {
  spec: ProductSpec
  revision: number
  updatedAt: string
  versions: ProductVersion[]
}
export type ProductPreview = {
  files: number
  size: number
  counts: number[]
  entries: { path: string; source: string; rule: number; size: number }[]
}
