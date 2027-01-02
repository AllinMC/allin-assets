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

it('升级旧库保留已有令牌，初始使用记录为空', () => {
  const sqlite = new Database(':memory:')
  sqlite.exec(
    "CREATE TABLE build_tokens (id TEXT PRIMARY KEY,token_hash TEXT); INSERT INTO build_tokens VALUES ('1','old-hash')",
  )
  migrate(sqlite)
  migrate(sqlite)
  expect(
    sqlite.query('SELECT token_hash,last_used_at,last_version FROM build_tokens').get(),
  ).toEqual({ token_hash: 'old-hash', last_used_at: null, last_version: null })
  sqlite.close()
})

it('迁移旧贴图发行记录时保留配方且不会附加自定义规则', () => {
  const sqlite = new Database(':memory:')
  sqlite.exec(
    "CREATE TABLE releases (recipe TEXT NOT NULL); INSERT INTO releases VALUES('minecraft-textures-v1')",
  )
  migrate(sqlite)
  migrate(sqlite)
  expect(sqlite.query('SELECT * FROM releases').get()).toEqual({
    recipe: 'minecraft-textures-v1',
    rules_json: null,
  })
  sqlite.close()
})
