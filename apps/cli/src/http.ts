import { resolveServer, resolveToken } from './config'
import type { CliContext } from './context'

/** 服务端返回的 API 错误 */
export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

export interface ApiOptions {
  method?: string
  body?: unknown
  raw?: Uint8Array<ArrayBuffer>
  /** 不附带 Bearer 令牌 */
  anonymous?: boolean
}

function authHeaders(ctx: CliContext, anonymous?: boolean): Headers {
  const headers = new Headers()
  if (!anonymous) {
    const token = resolveToken(ctx)
    if (token) headers.set('authorization', `Bearer ${token}`)
  }
  return headers
}

/** 轻量 API 客户端（JSON + 对象下载） */
export class ApiClient {
  readonly serverUrl: string

  constructor(
    private readonly ctx: CliContext,
    explicitServer?: string,
  ) {
    this.serverUrl = resolveServer(ctx, explicitServer)
  }

  async request<T = unknown>(path: string, options: ApiOptions = {}): Promise<T> {
    const headers = authHeaders(this.ctx, options.anonymous)
    let body: BodyInit | undefined
    if (options.raw !== undefined) {
      body = options.raw
      headers.set('content-type', 'application/octet-stream')
    } else if (options.body !== undefined) {
      body = JSON.stringify(options.body)
      headers.set('content-type', 'application/json')
    }
    const res = await fetch(this.serverUrl + path, {
      method: options.method ?? 'GET',
      headers,
      body,
    })
    const text = await res.text()
    let json: unknown = null
    try {
      json = JSON.parse(text)
    } catch {
      // 非 JSON 响应
    }
    if (!res.ok) {
      const error = (json as { error?: { code?: string; message?: string } } | null)?.error
      throw new ApiError(
        res.status,
        error?.code ?? 'HTTP_ERROR',
        error?.message ?? `请求失败（HTTP ${res.status}）`,
      )
    }
    return json as T
  }

  /** 下载对象原始字节 */
  async download(path: string): Promise<Uint8Array<ArrayBuffer>> {
    const res = await fetch(this.serverUrl + path, { headers: authHeaders(this.ctx) })
    if (!res.ok) throw new ApiError(res.status, 'DOWNLOAD_FAILED', `下载失败（HTTP ${res.status}）`)
    return new Uint8Array(await res.arrayBuffer())
  }
}
