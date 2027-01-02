import type { Role } from '@allin-assets/api-client'

export type Permission =
  | 'org.settings'
  | 'member.manage'
  | 'repo.create'
  | 'repo.read'
  | 'repo.write'
  | 'submission.review'
  | 'lock.force'

const ALL_PERMISSIONS: readonly Permission[] = [
  'org.settings',
  'member.manage',
  'repo.create',
  'repo.read',
  'repo.write',
  'submission.review',
  'lock.force',
]

/** 与服务端一致的 角色 → 权限点 映射（仅用于前端展示 / 按钮显隐） */
const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  owner: ALL_PERMISSIONS,
  admin: ALL_PERMISSIONS,
  reviewer: ['repo.read', 'repo.write', 'submission.review'],
  artist: ['repo.read', 'repo.write'],
}

export function can(role: Role | undefined | null, permission: Permission): boolean {
  return !!role && ROLE_PERMISSIONS[role].includes(permission)
}

export const ROLE_LABEL: Record<Role, string> = {
  owner: '所有者',
  admin: '管理员',
  reviewer: '评审员',
  artist: '美术',
}
