export interface RepoAddressTarget {
  scope: 'assets' | 'staging'
  dir: string
}

function cleanSegments(raw: string): string[] | null {
  let decoded: string
  try {
    decoded = decodeURIComponent(raw)
  } catch {
    decoded = raw
  }
  const segments = decoded
    .replace(/\\/g, '/')
    .split('/')
    .map((segment) => segment.trim())
    .filter(Boolean)
  if (segments.some((segment) => segment === '.' || segment === '..')) return null
  return segments
}

/**
 * 解析地址栏输入，支持：
 * - 相对路径（assets/models、staging/models 或 models/sub，按当前上下文补全）
 * - 仓库内绝对路径（/assets/models、/staging/models、/org/repo/assets/models）
 * - 完整 URL（保留 ?dir= 查询参数）
 */
export function parseRepoAddress(
  raw: string,
  { org, repo, scope }: { org: string; repo: string; scope: 'assets' | 'staging' },
): RepoAddressTarget | null {
  const input = raw.trim()
  let pathPart = input
  let queryDir = ''

  if (input) {
    try {
      if (/^https?:\/\//i.test(input)) {
        const url = new URL(input)
        pathPart = url.pathname
        queryDir = url.searchParams.get('dir') ?? ''
      } else if (input.startsWith('/') || input.startsWith('?')) {
        const url = new URL(input, 'https://example.invalid')
        pathPart = url.pathname
        queryDir = url.searchParams.get('dir') ?? ''
      } else if (input.includes('?')) {
        const index = input.indexOf('?')
        pathPart = input.slice(0, index)
        queryDir = new URLSearchParams(input.slice(index + 1)).get('dir') ?? ''
      }
    } catch {
      return null
    }
  }

  const segments = cleanSegments(pathPart)
  if (!segments) return null
  let index = 0
  if (org && repo && segments[index] === org && segments[index + 1] === repo) {
    index += 2
  }
  let rest = segments.slice(index)
  let targetScope = scope
  if (rest[0] === 'assets') {
    targetScope = 'assets'
    rest = rest.slice(1)
  } else if (rest[0] === 'staging') {
    targetScope = 'staging'
    rest = rest.slice(1)
  }

  let dir = rest.join('/')
  if (!dir && queryDir) {
    const querySegments = cleanSegments(queryDir)
    if (!querySegments) return null
    dir = querySegments.join('/')
  }
  return { scope: targetScope, dir }
}
