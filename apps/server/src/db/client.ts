import { Database } from 'bun:sqlite'
import { drizzle } from 'drizzle-orm/bun-sqlite'
import * as schema from './schema'

/** 打开 SQLite 数据库并返回 Drizzle 实例（path 可传 ':memory:' 用于测试） */
export function createDb(path: string) {
  const sqlite = new Database(path)
  sqlite.exec('PRAGMA journal_mode = WAL;')
  const db = drizzle(sqlite, { schema })
  return { sqlite, db }
}
