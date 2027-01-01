import { Hono } from 'hono'
import type { AppDb } from '../../infrastructure/db/client'
import type { StorageDriver } from '../../infrastructure/storage/driver'
import { adminRoutes } from './routes/admin'
import { authRoutes } from './routes/auth'
import { lockRoutes } from './routes/locks'
import { objectRoutes } from './routes/objects'
import { orgRoutes } from './routes/orgs'
import { repoRoutes } from './routes/repos'
import { revisionRoutes } from './routes/revisions'
import { releaseRoutes } from './routes/releases'
import { submissionRoutes } from './routes/submissions'

export interface AppDeps {
  storage: StorageDriver
}

/** 创建 Hono 应用（不启动监听，便于测试） */
export function createApp(db: AppDb, deps: AppDeps) {
  const app = new Hono()

  // 健康检查：进程存活即 200
  app.get('/health', (c) => c.json({ status: 'ok' }))

  // 根路径占位（后续由前端静态资源接管）
  app.get('/', (c) => c.text('AllinAssets API'))

  app.route('/api/v1/auth', authRoutes(db))
  app.route('/api/v1/orgs', orgRoutes(db))
  app.route('/api/v1/orgs', repoRoutes(db))
  app.route('/api/v1/orgs', revisionRoutes(db))
  app.route('/api/v1/orgs', releaseRoutes(db, deps.storage))
  app.route('/api/v1/orgs', objectRoutes(db, deps.storage))
  app.route('/api/v1/orgs', submissionRoutes(db))
  app.route('/api/v1/orgs', lockRoutes(db))
  app.route('/api/v1/admin', adminRoutes(db))

  return app
}
