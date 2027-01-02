import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createApp } from './interfaces/http/app'
import { createDb } from './infrastructure/db/client'
import { migrate } from './infrastructure/db/migrate'
import { ensureBootstrapAdminFromEnv } from './application/admin/bootstrap'
import { loadConfig } from './infrastructure/config'
import { createStorageDriver } from './infrastructure/storage'

const config = loadConfig()

// 确保数据库目录存在（:memory: 时跳过）
if (config.databasePath !== ':memory:') {
  mkdirSync(dirname(config.databasePath), { recursive: true })
}

const { sqlite, db } = createDb(config.databasePath)
migrate(sqlite)

// 首次启动引导：环境变量提供管理员邮箱 / 口令且尚无管理员时创建首个管理员
await ensureBootstrapAdminFromEnv(db)

const storage = createStorageDriver(config.storage)
const app = createApp(db, {
  storage,
  adminRoot: process.env.ADMIN_ROOT || resolve(import.meta.dir, '../../admin/dist'),
  webRoot: process.env.WEB_ROOT || resolve(import.meta.dir, '../../app/dist'),
})

const server = Bun.serve({
  hostname: process.env.HOST || '0.0.0.0',
  port: config.port,
  fetch: app.fetch,
})

console.log(`AllinAssets server 已启动：http://localhost:${server.port}`)
