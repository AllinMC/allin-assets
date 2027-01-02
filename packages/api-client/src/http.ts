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

export type Transport = (path: string, options?: RequestInit) => Promise<Response>
export const browserTransport: Transport = (path, options) =>
  fetch('/api/v1' + path, { ...options, credentials: 'include' })

export function createRequester(send: Transport) {
  return async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const headers = new Headers()
    let body: BodyInit | undefined
    if (options.raw !== undefined) {
      body = options.raw
      headers.set('content-type', 'application/octet-stream')
    } else if (options.body !== undefined) {
      body = JSON.stringify(options.body)
      headers.set('content-type', 'application/json')
    }
    const res = await send(path, {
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
      const err = (json as { error?: { code?: string; message?: string } } | null)?.error
      throw new ApiError(
        res.status,
        err?.code ?? 'HTTP_ERROR',
        err?.message ?? `请求失败（HTTP ${res.status}）`,
      )
    }
    return json as T
  }
}
export const request = createRequester(browserTransport)
