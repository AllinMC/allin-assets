import type { BuildTokenRequest, PublishRelease, ReleaseInfo } from '@allin-assets/protocol'
export {
  releaseAlias,
  multiReleaseLockText,
  selectTextures,
  planRelease,
  BUNDLE,
  type BundleRule,
  releaseVersionSchema,
  releaseLockText,
  type ReleaseInfo,
} from '@allin-assets/protocol'

export interface BuildTokenInfo {
  lastUsedAt: string | null
  lastVersion: string | null
  id: string
  name: string
  createdBy: string
  createdAt: string
  expiresAt: string
}

/** 服务端 API 错误（{ error: { code, message } }） */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

interface RequestOptions {
  method?: string
  body?: unknown
  raw?: Uint8Array<ArrayBuffer>
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers()
  let body: BodyInit | undefined
  if (options.raw !== undefined) {
    body = options.raw
    headers.set('content-type', 'application/octet-stream')
  } else if (options.body !== undefined) {
    body = JSON.stringify(options.body)
    headers.set('content-type', 'application/json')
  }
  const res = await fetch(`/api/v1${path}`, {
    method: options.method ?? 'GET',
    headers,
    body,
    credentials: 'include',
  })
  const text = await res.text()
  let json: unknown = null
  try {
    json = JSON.parse(text)
  } catch {
    // 非 JSON 响应
  }
  if (!res.ok) {
    const err = (json as { error?: { code?: string; message?: string } } | null)?.error
    throw new ApiError(
      res.status,
      err?.code ?? 'HTTP_ERROR',
      err?.message ?? `请求失败（HTTP ${res.status}）`,
    )
  }
  return json as T
}

export type Role = 'owner' | 'admin' | 'reviewer' | 'artist'
export type SubmissionStatus = 'draft' | 'in_review' | 'approved' | 'rejected' | 'merged'
export type ChangeAction = 'add' | 'modify' | 'delete'

export interface User {
  id: string
  email: string
  displayName: string
}
export interface Membership {
  id: string
  slug: string
  name: string
  role: Role
}
export interface MeResponse {
  user: User
  orgs: Membership[]
}
export interface Org {
  id: string
  slug: string
  name: string
  quotaObjectSize: number | null
  quotaStorage: number | null
}
export interface OrgWithRole extends Org {
  role: Role
}
export interface OrgUsage {
  storageUsed: number
  objectCount: number
}
export interface Repo {
  id: string
  orgId: string
  slug: string
  name: string
  latestRevision: number
}
export interface TreeEntry {
  modelFormat?: 'bbmodel'
  path: string
  kind: string
  sha256: string
  size: number
  /** 文件首次出现的时间；合成 / 旧接口数据可能缺省 */
  createdAt?: string
  /** 文件内容最后一次变更的时间；合成 / 旧接口数据可能缺省 */
  modifiedAt?: string
}
export interface TreeResponse {
  revision: number
  entries: TreeEntry[]
}
export interface Revision {
  id: string
  repoId: string
  number: number
  message: string
  authorId: string
  createdAt: string
}
export interface DiffEntry {
  path: string
  action: ChangeAction
  before: { sha256: string; size: number } | null
  after: { sha256: string; size: number } | null
}
export interface Submission {
  id: string
  repoId: string
  authorId: string
  title: string
  description?: string
  status: SubmissionStatus
  baseRevision: number
  createdAt: string
}
export interface SubmissionChange {
  path: string
  action: ChangeAction
  sha256?: string
}
export interface Review {
  id: string
  submissionId?: string
  reviewerId: string
  verdict: 'approve' | 'reject'
  comment?: string
  createdAt: string
}
export interface SubmissionDetail {
  submission: Submission
  changes: SubmissionChange[]
  reviews: Review[]
}
export interface Member {
  userId: string
  email: string
  displayName: string
  role: Role
}
/** 文件锁（路径级独占锁） */
export interface Lock {
  id: string
  repoId: string
  path: string
  holderId: string
  expiresAt: string
}
/** 个人访问令牌（列表不回显明文） */
export interface PersonalToken {
  id: string
  name: string
  expiresAt: string | null
  createdAt: string
}
/** 对象批量协商结果条目 */
export interface ObjectBatchResult {
  sha256: string
  size: number
  actions: {
    upload?: { href: string }
    download?: { href: string }
  }
  error?: { code: string; message: string }
}

/** 对象下载 / 预览地址（同源 Cookie 鉴权，可直接用于 img / audio） */
export function objectUrl(org: string, repo: string, sha256: string): string {
  return `/api/v1/orgs/${org}/repos/${repo}/objects/${sha256}`
}

export { sha256Hex, sha256HexFallback } from './sha256'

export const api = {
  me: () => request<MeResponse>('/auth/me'),
  login: (body: { email: string; password: string }) =>
    request<{ user: User }>('/auth/login', { method: 'POST', body }),
  logout: () => request<{ ok: true }>('/auth/logout', { method: 'POST', body: {} }),
  register: (body: { email: string; password: string; displayName: string }) =>
    request<{ user: User }>('/auth/register', { method: 'POST', body }),
  tokens: () => request<{ items: PersonalToken[] }>('/auth/tokens'),
  createToken: (body: { name: string; expiresAt?: string }) =>
    request<{ id: string; token: string }>('/auth/tokens', { method: 'POST', body }),
  deleteToken: (id: string) => request<{ ok: true }>(`/auth/tokens/${id}`, { method: 'DELETE' }),

  orgs: () => request<{ items: OrgWithRole[] }>('/orgs'),
  org: (org: string) => request<{ org: Org; role: Role; usage: OrgUsage }>(`/orgs/${org}`),
  createOrg: (body: { slug: string; name: string }) =>
    request<{ org: Org; role: Role }>('/orgs', { method: 'POST', body }),
  members: (org: string) => request<{ items: Member[] }>(`/orgs/${org}/members`),
  addMember: (org: string, body: { email?: string; userId?: string; role: Role }) =>
    request<{ userId: string; role: Role }>(`/orgs/${org}/members`, { method: 'POST', body }),
  updateMember: (org: string, userId: string, body: { role: Role }) =>
    request<{ userId: string; role: Role }>(`/orgs/${org}/members/${userId}`, {
      method: 'PATCH',
      body,
    }),
  removeMember: (org: string, userId: string) =>
    request<{ ok: true }>(`/orgs/${org}/members/${userId}`, { method: 'DELETE' }),

  repos: (org: string) => request<{ items: Repo[] }>(`/orgs/${org}/repos`),
  repo: (org: string, repo: string) => request<{ repo: Repo }>(`/orgs/${org}/repos/${repo}`),
  createRepo: (org: string, body: { slug: string; name: string }) =>
    request<{ repo: Repo }>(`/orgs/${org}/repos`, { method: 'POST', body }),

  tree: (org: string, repo: string, rev?: number) =>
    request<TreeResponse>(`/orgs/${org}/repos/${repo}/tree${rev ? `?rev=${rev}` : ''}`),
  commits: (org: string, repo: string, limit?: number) =>
    request<{ items: Revision[] }>(
      `/orgs/${org}/repos/${repo}/commits${limit ? `?limit=${limit}` : ''}`,
    ),
  commit: (org: string, repo: string, rev: number) =>
    request<{ revision: Revision }>(`/orgs/${org}/repos/${repo}/commits/${rev}`),
  diff: (org: string, repo: string, from?: number, to?: number) => {
    const qs = new URLSearchParams()
    if (from !== undefined) qs.set('from', String(from))
    if (to !== undefined) qs.set('to', String(to))
    const query = qs.toString()
    return request<{ from: number; to: number; entries: DiffEntry[] }>(
      `/orgs/${org}/repos/${repo}/diff${query ? `?${query}` : ''}`,
    )
  },

  submissions: (org: string, repo: string, status?: SubmissionStatus) =>
    request<{ items: Submission[] }>(
      `/orgs/${org}/repos/${repo}/submissions${status ? `?status=${status}` : ''}`,
    ),
  submission: (org: string, repo: string, id: string) =>
    request<SubmissionDetail>(`/orgs/${org}/repos/${repo}/submissions/${id}`),
  createSubmission: (
    org: string,
    repo: string,
    body: {
      title: string
      description?: string
      baseRevision: number
      changes: SubmissionChange[]
    },
  ) =>
    request<{ submission: Submission }>(`/orgs/${org}/repos/${repo}/submissions`, {
      method: 'POST',
      body,
    }),
  review: (
    org: string,
    repo: string,
    id: string,
    body: { verdict: 'approve' | 'reject'; comment?: string },
  ) =>
    request<{ review: Review; submission: Submission }>(
      `/orgs/${org}/repos/${repo}/submissions/${id}/reviews`,
      { method: 'POST', body },
    ),
  merge: (org: string, repo: string, id: string) =>
    request<{ revision: Revision; submission: Submission }>(
      `/orgs/${org}/repos/${repo}/submissions/${id}/merge`,
      { method: 'POST', body: {} },
    ),
  uploadObject: (org: string, repo: string, sha256: string, bytes: Uint8Array<ArrayBuffer>) =>
    request<{ object: { sha256: string; size: number } }>(
      `/orgs/${org}/repos/${repo}/objects/${sha256}`,
      { method: 'PUT', raw: bytes },
    ),
  objectsBatch: (
    org: string,
    repo: string,
    body: { operation: 'upload' | 'download'; objects: { sha256: string; size: number }[] },
  ) =>
    request<{ objects: ObjectBatchResult[] }>(`/orgs/${org}/repos/${repo}/objects/batch`, {
      method: 'POST',
      body,
    }),

  releases: (org: string, repo: string) =>
    request<{ items: ReleaseInfo[] }>(`/orgs/${org}/repos/${repo}/releases`),
  publish: (org: string, repo: string, body: PublishRelease) =>
    request<{ release: ReleaseInfo }>(`/orgs/${org}/repos/${repo}/releases`, {
      method: 'POST',
      body,
    }),
  buildTokens: (org: string, repo: string) =>
    request<{ items: BuildTokenInfo[] }>(`/orgs/${org}/repos/${repo}/build-tokens`),
  issueBuildToken: (org: string, repo: string, body: BuildTokenRequest) =>
    request<BuildTokenInfo & { token: string }>(`/orgs/${org}/repos/${repo}/build-tokens`, {
      method: 'POST',
      body,
    }),
  revokeBuildToken: (org: string, repo: string, id: string) =>
    request<{ ok: true }>(`/orgs/${org}/repos/${repo}/build-tokens/${id}`, { method: 'DELETE' }),

  locks: (org: string, repo: string) =>
    request<{ items: Lock[] }>(`/orgs/${org}/repos/${repo}/locks`),
  addLock: (org: string, repo: string, path: string) =>
    request<{ lock: Lock }>(`/orgs/${org}/repos/${repo}/locks`, {
      method: 'POST',
      body: { path },
    }),
  releaseLock: (org: string, repo: string, id: string) =>
    request<{ ok: true }>(`/orgs/${org}/repos/${repo}/locks/${id}`, { method: 'DELETE' }),
}
export type {
  DraftManifest,
  Product,
  ProductSpec,
  ProductVersion,
  ProductPreview,
} from '@allin-assets/protocol'
export { detectBlockbench, isBlockbenchProject } from '@allin-assets/protocol'
