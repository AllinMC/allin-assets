import { Hono } from 'hono'
import type { AppDb } from '../../infrastructure/db/client'
import { adminRoutes } from './routes/admin'
import { authRoutes } from './routes/auth'
import { orgRoutes } from './routes/orgs'

/** 创建 Hono 应用（不启动监听，便于测试） */
export function createApp(db: AppDb) {
  const app = new Hono()

  // 健康检查：进程存活即 200
  app.get('/health', (c) => c.json({ status: 'ok' }))

  // 根路径占位（后续由前端静态资源接管）
  app.get('/', (c) => c.text('AllinAssets API'))

  app.route('/api/v1/auth', authRoutes(db))
  app.route('/api/v1/orgs', orgRoutes(db))
  app.route('/api/v1/admin', adminRoutes(db))

  return app
}
