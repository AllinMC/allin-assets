import { z } from 'zod'
import { createOrgRequestSchema, orgSchema, addOrgMemberRequestSchema } from '../org'
import { ulidSchema } from '../common'
import type { Role } from '../auth'
import type { platformSettingsSchema } from './settings'

export const adminUserSearchSchema = z.object({ query: z.string().trim().max(254) }).strict()
const name = z.string().trim().min(1).max(128)
export const adminCreateOrgSchema = createOrgRequestSchema
  .extend({
    name,
    ownerEmail: z.string().email().optional(),
    ownerId: ulidSchema.optional(),
  })
  .strict()
  .refine((v) => Boolean(v.ownerEmail) !== Boolean(v.ownerId))

export const adminUpdateOrgSchema = orgSchema
  .pick({ quotaObjectSize: true, quotaStorage: true })
  .extend({ name })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0)
export const adminAddMemberSchema = addOrgMemberRequestSchema
  .strict()
  .refine((v) => Boolean(v.email) !== Boolean(v.userId))

export const auditFilterSchema = z
  .object({
    org: z.string().max(32).optional(),
    actor: z.string().max(128).optional(),
    target: z.string().max(128).optional(),
    action: z.string().max(64).optional(),
    result: z.enum(['success', 'failure']).optional(),
    from: z.iso.datetime().optional(),
    until: z.iso.datetime().optional(),
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(30),
  })
  .strict()
  .refine((v) => !v.from || !v.until || Date.parse(v.from) < Date.parse(v.until))
export type AuditFilter = z.infer<typeof auditFilterSchema>
export type AdminSettings = z.infer<typeof platformSettingsSchema>
export interface AccountSummary {
  id: string
  displayName: string
  emailHint: string
}
export interface AdminIdentity extends AccountSummary {
  createdAt: string
}
export interface AdminSession {
  admin: AccountSummary | null
  needsBootstrap: boolean
}
export type AdminOrg = z.infer<typeof orgSchema> & {
  createdAt: string
  memberCount: number
  usage: { storageUsed: number; objectCount: number }
}
export interface AdminMember {
  userId: string
  displayName: string
  emailHint: string
  role: Role
}
export interface AdminEvent {
  id: string
  createdAt: string
  action: string
  actor: string
  actorName: string
  target: string | null
  org: string | null
  result: 'success' | 'failure'
  detail: string | null
}
export interface AuditPage {
  items: AdminEvent[]
  total: number
}
