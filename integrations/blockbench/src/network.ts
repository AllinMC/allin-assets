import type { Transport } from '@allin-assets/api-client'

type NativeHttps = typeof import('node:https')
declare function requireNativeModule(
  name: 'https',
  options: { message: string },
): NativeHttps | undefined

export function endpoint(value: string) {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw Error('请填写有效的 HTTPS 服务地址')
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  )
    throw Error('请填写 HTTPS 根地址，不含路径、参数或凭据')
  return url.origin
}

const maxResponse = 64 * 1024 * 1024
/** 仅连接用户指定的同一 HTTPS 服务，不跟随重定向。不使用 Blockbench 全局 Cookie。 */
export function connection(address: string, certificate: string, native?: NativeHttps) {
  const base = endpoint(address)
  const ca = certificate.trim()
  if (ca && !/^-----BEGIN CERTIFICATE-----[A-Za-z0-9+/=\s]+-----END CERTIFICATE-----$/.test(ca))
    throw Error('只接受一份 PEM 公共证书，禁止粘贴私钥')
  const https =
    native ??
    requireNativeModule('https', {
      message: '仅连接指定的 AllinAssets 服务，用于登录、读取模型和保存个人暂存。',
    })
  if (!https) throw Error('请允许插件使用 HTTPS')
  let controller = new AbortController()
  let cookie = ''
  const send: Transport = async (path, options = {}) => {
    const signal = controller.signal
    if (!path.startsWith('/') || path.includes('\\') || path.includes('..'))
      throw Error('接口路径错误')
    const url = new URL('/api/v1' + path, base)
    if (url.origin !== base || !url.pathname.startsWith('/api/v1/')) throw Error('接口路径错误')
    const headers = new Headers(options.headers)
    const payload =
      options.body instanceof Blob
        ? new Uint8Array(await options.body.arrayBuffer())
        : typeof options.body === 'string'
          ? new TextEncoder().encode(options.body)
          : undefined
    if (payload) headers.set('content-length', String(payload.byteLength))
    if (options.body instanceof Blob) headers.set('content-type', options.body.type)
    if (cookie) headers.set('cookie', cookie)
    return new Promise<Response>((resolve, reject) => {
      if (signal.aborted) return reject(Error('连接已关闭'))
      const fail = () => reject(Error('连接失败，请检查内网、地址和证书。未确认的修改仍在本地。'))
      const req = https.request(
        url,
        {
          method: options.method ?? 'GET',
          headers: Object.fromEntries(headers.entries()),
          signal,
          ca: ca || undefined,
          agent: false,
          rejectUnauthorized: true,
        },
        (res) => {
          const chunks: Uint8Array<ArrayBuffer>[] = []
          let size = 0
          res.on('error', fail)
          res.on('data', (chunk: Uint8Array<ArrayBuffer>) => {
            size += chunk.byteLength
            if (size > maxResponse) {
              reject(Error('响应过大，已停止读取'))
              res.destroy()
              return
            }
            chunks.push(chunk)
          })
          res.on('end', () => {
            if (!res.complete || signal.aborted) return fail()
            const status = res.statusCode ?? 500
            if (status === 200 && path === '/auth/login') {
              const value = res.headers['set-cookie']
                ?.find((item) => item.startsWith('allin_session='))
                ?.split(';')[0]
              if (!value) return reject(Error('服务没有返回个人登录会话'))
              cookie = value
            }
            resolve(
              new Response(
                status === 204 || status === 205 || status === 304 ? null : new Blob(chunks),
                { status },
              ),
            )
          })
        },
      )
      req.setTimeout(30000, () => req.destroy(Error('timeout')))
      req.on('error', fail)
      req.end(payload)
    })
  }
  return {
    send,
    cancel() {
      controller.abort()
      controller = new AbortController()
    },
    close() {
      controller.abort()
      cookie = ''
    },
  }
}
