import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { createApp } from './app'
import { createDb } from './db/client'
import { migrate } from './db/migrate'

const databasePath = process.env.DATABASE_PATH ?? './data/allin.db'

// 确保数据库目录存在（:memory: 时跳过）
if (databasePath !== ':memory:') {
  mkdirSync(dirname(databasePath), { recursive: true })
}

const { sqlite } = createDb(databasePath)
migrate(sqlite)

const app = createApp()
const port = Number(process.env.PORT ?? 3000)

const server = Bun.serve({ port, fetch: app.fetch })

console.log(`AllinAssets server 已启动：http://localhost:${server.port}`)
