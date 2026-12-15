import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createApp } from './interfaces/http/app'
import { createDb } from './infrastructure/db/client'
import { migrate } from './infrastructure/db/migrate'
import { ensureBootstrapAdminFromEnv } from './application/admin/bootstrap'

const databasePath = process.env.DATABASE_PATH ?? './data/allin.db'

// 确保数据库目录存在（:memory: 时跳过）
if (databasePath !== ':memory:') {
  mkdirSync(dirname(databasePath), { recursive: true })
}

const { sqlite, db } = createDb(databasePath)
migrate(sqlite)

// 首次启动引导：环境变量提供管理员邮箱 / 口令且尚无管理员时创建首个管理员
await ensureBootstrapAdminFromEnv(db)

const app = createApp(db)
const port = Number(process.env.PORT ?? 3000)

const server = Bun.serve({ port, fetch: app.fetch })

console.log(`AllinAssets server 已启动：http://localhost:${server.port}`)
