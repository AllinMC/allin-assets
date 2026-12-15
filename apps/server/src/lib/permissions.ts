import type { Role } from '@allin-assets/protocol'

/** 权限点（服务端中间件只查点，不查角色） */
export const PERMISSIONS = [
  'org.settings',
  'member.manage',
  'repo.create',
  'repo.read',
  'repo.write',
  'submission.review',
  'lock.force',
] as const

export type Permission = (typeof PERMISSIONS)[number]

/** 角色 → 权限点（组织级角色，作用该组织全部仓库） */
const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: PERMISSIONS,
  admin: PERMISSIONS,
  reviewer: ['repo.read', 'repo.write', 'submission.review'],
  artist: ['repo.read', 'repo.write'],
}

/** 判定某角色是否拥有某权限点 */
export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission)
}
