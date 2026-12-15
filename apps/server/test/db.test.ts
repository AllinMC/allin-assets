import { describe, expect, it } from 'bun:test'
import { Database } from 'bun:sqlite'
import { migrate } from '../src/infrastructure/db/migrate'

describe('数据库迁移', () => {
  it('建表后核心表存在', () => {
    const sqlite = new Database(':memory:')
    migrate(sqlite)
    const rows = sqlite.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as {
      name: string
    }[]
    const names = rows.map((r) => r.name)
    expect(names).toContain('orgs')
    expect(names).toContain('repos')
    expect(names).toContain('submissions')
    expect(names).toContain('settings')
  })

  it('重复执行迁移保持幂等', () => {
    const sqlite = new Database(':memory:')
    migrate(sqlite)
    migrate(sqlite)
    const rows = sqlite.query("SELECT name FROM sqlite_master WHERE type = 'table'").all() as {
      name: string
    }[]
    expect(rows.length).toBeGreaterThan(0)
  })
})
