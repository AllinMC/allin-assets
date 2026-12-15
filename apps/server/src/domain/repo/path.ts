/** 仓库内路径是否合法：非空、不以 / 开头或结尾、不含空段 / . / .. / 反斜杠 */
export function isValidRepoPath(path: string): boolean {
  if (!path || path.startsWith('/') || path.endsWith('/')) return false
  if (path.includes('\\') || path.includes('\0')) return false
  return path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..')
}
