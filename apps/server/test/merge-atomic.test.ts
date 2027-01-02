import { expect, it } from 'bun:test'
import { sha256Hex } from '../src/infrastructure/crypto'
import { makeTestApp, signupAndLogin, postJson } from './helpers'
import { patchPlatformSettings } from '../src/application/settings/settings'
import { mergeSubmission } from '../src/application/submission/submission'
import { repos, users } from '../src/infrastructure/db/schema'

it('写入第二条路径中断时，修订号、快照、状态、审计一起回滚，随后可以重试', async () => {
  const { db, app, sqlite } = makeTestApp()
  patchPlatformSettings(db, { registrationEnabled: true })
  const cookie = await signupAndLogin(app, 'owner@example.com')
  await postJson(app, '/api/v1/orgs', { name: 'Studio', slug: 'studio' }, { cookie })
  await postJson(app, '/api/v1/orgs/studio/repos', { name: 'Art', slug: 'art' }, { cookie })
  const path = '/api/v1/orgs/studio/repos/art'
  const sha256 = sha256Hex('image')
  await app.request(path + '/objects/' + sha256, {
    method: 'PUT',
    body: 'image',
    headers: { cookie },
  })
  const response = await postJson(
    app,
    path + '/submissions',
    {
      title: '图标',
      baseRevision: 0,
      changes: ['a', 'b', 'c'].map((path) => ({ action: 'add', path, sha256 })),
    },
    { cookie },
  )
  const { submission } = (await response.json()) as { submission: { id: string } }
  await postJson(
    app,
    path + '/submissions/' + submission.id + '/reviews',
    { verdict: 'approve' },
    { cookie },
  )
  sqlite.exec(
    "CREATE TEMP TRIGGER interrupt_write BEFORE INSERT ON tree_entries WHEN NEW.path = 'b' BEGIN SELECT RAISE(ABORT, 'simulated failure'); END",
  )
  const merge = () =>
    mergeSubmission(
      db,
      db.select().from(repos).get()!,
      submission.id,
      db.select().from(users).get()!.id,
    )
  expect(merge).toThrow()
  expect(sqlite.query('SELECT next_revision FROM repos').get()).toEqual({ next_revision: 1 })
  expect(sqlite.query('SELECT * FROM revisions').all()).toHaveLength(0)
  expect(sqlite.query('SELECT * FROM tree_entries').all()).toHaveLength(0)
  expect(
    sqlite.query("SELECT * FROM audit_logs WHERE action='submission.merge'").all(),
  ).toHaveLength(0)
  expect(sqlite.query('SELECT status FROM submissions').get()).toEqual({ status: 'approved' })
  sqlite.exec('DROP TRIGGER interrupt_write')
  expect(merge().status).toBe('ok')
  expect(sqlite.query('SELECT * FROM tree_entries').all()).toHaveLength(3)
  sqlite.close()
})
