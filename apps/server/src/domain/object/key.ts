/**
 * 对象在存储后端里的键。
 * 按组织前缀隔离（租户边界），sha256 前两段分目录避免单目录文件过多。
 */
export function objectStorageKey(orgId: string, sha256: string): string {
  return `orgs/${orgId}/objects/${sha256.slice(0, 2)}/${sha256.slice(2, 4)}/${sha256}`
}
