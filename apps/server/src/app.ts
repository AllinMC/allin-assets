import { Hono } from 'hono'

/** 创建 Hono 应用（不启动监听，便于测试） */
export function createApp() {
  const app = new Hono()

  // 健康检查：进程存活即 200
  app.get('/health', (c) => c.json({ status: 'ok' }))

  // 根路径占位（后续由前端静态资源接管）
  app.get('/', (c) => c.text('AllinAssets API'))

  return app
}
