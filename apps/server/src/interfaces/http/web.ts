import { join } from 'node:path'
import type { Hono } from 'hono'

/** 仅允许 Vite 产物和品牌图。缺失 API、管理端及静态文件不能被 SPA 接管。 */
export function mountUserWeb(app: Hono, root: string) {
  app.get('*', async (c) => {
    const path = c.req.path
    if (/^\/(?:api|admin|health)(?:\/|$)/.test(path)) return c.notFound()
    const asset = /^\/assets\/[a-zA-Z0-9_.-]+\.(js|css|woff2|png|svg)$/.test(path)
    const logo = path === '/allin-assets.png'
    if (
      !asset &&
      !logo &&
      path !== '/' &&
      (!c.req.header('accept')?.includes('text/html') ||
        !/^\/[a-z0-9-]+(?:\/[a-z0-9-]+){0,3}\/?$/.test(path))
    )
      return c.notFound()
    const file = Bun.file(join(root, asset || logo ? path.slice(1) : 'index.html'))
    if (!(await file.exists())) return path === '/' ? c.text('AllinAssets API') : c.notFound()
    return new Response(file, {
      headers: {
        'Content-Type': file.type,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': asset ? 'public, max-age=31536000, immutable' : 'no-cache',
      },
    })
  })
}

/** 管理端使用独立产物和哈希导航，明确限制访问入口和静态文件名。 */
export function mountAdminWeb(app: Hono, root: string) {
  app.get('/admin', (c) => c.redirect('/admin/'))
  app.get('/admin/*', async (c) => {
    const path = c.req.path.slice('/admin/'.length)
    if (path && !/^assets\/[A-Za-z0-9_.-]+\.(?:js|css|woff2|png|svg)$/.test(path))
      return c.notFound()
    const file = Bun.file(join(root, path || 'index.html'))
    if (!(await file.exists())) return c.notFound()
    return new Response(file, {
      headers: {
        'Content-Type': file.type,
        'Cache-Control': path ? 'public, max-age=31536000, immutable' : 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy':
          "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      },
    })
  })
}
