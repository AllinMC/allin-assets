import { Database } from 'bun:sqlite'
import { drizzle } from 'drizzle-orm/bun-sqlite'
import * as schema from './schema'

/** 打开 SQLite 数据库并返回 Drizzle 实例（path 可传 ':memory:' 用于测试） */
export function createDb(path: string) {
  const sqlite = new Database(path)
  sqlite.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;')
  const db = drizzle(sqlite, { schema })
  return { sqlite, db }
}

/** 服务端统一的 Drizzle 数据库类型 */
export type AppDb = ReturnType<typeof createDb>['db']
