import { describe, expect, it } from 'bun:test'
import { patchPlatformSettings } from '../src/application/settings/settings'
import { auditLogs, orgMembers, users } from '../src/infrastructure/db/schema'
import { makeTestApp, postJson, signupAndLogin } from './helpers'
import { and, eq } from 'drizzle-orm'

describe('审计日志', () => {
  it('登录与成员权限变更会记录审计日志', async () => {
    const { app, db } = makeTestApp()
    patchPlatformSettings(db, { registrationEnabled: true })

    const owner = await signupAndLogin(app, 'owner@example.com')
    await signupAndLogin(app, 'member@example.com')
    await postJson(app, '/api/v1/orgs', { slug: 'studio', name: 'Studio' }, { cookie: owner })

    const ownerRow = db.select().from(users).where(eq(users.email, 'owner@example.com')).get()!
    const memberRow = db.select().from(users).where(eq(users.email, 'member@example.com')).get()!

    // 登录审计（signupAndLogin 里各登录了一次）
    let rows = db.select().from(auditLogs).all()
    expect(
      rows.filter((row) => row.action === 'auth.login' && row.actor === ownerRow.id).length,
    ).toBe(1)
    expect(
      rows.filter((row) => row.action === 'auth.login' && row.actor === memberRow.id).length,
    ).toBe(1)

    // 加成员 → member.add
    await postJson(
      app,
      '/api/v1/orgs/studio/members',
      { email: 'member@example.com', role: 'artist' },
      { cookie: owner },
    )
    rows = db.select().from(auditLogs).all()
    const addLog = rows.find((row) => row.action === 'member.add')
    expect(addLog?.actor).toBe(ownerRow.id)
    expect(addLog?.target).toBe(memberRow.id)
    expect(addLog?.orgId).not.toBeNull()

    // 改角色 → member.role
    const patched = await app.request(`/api/v1/orgs/studio/members/${memberRow.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: owner },
      body: JSON.stringify({ role: 'reviewer' }),
    })
    expect(patched.status).toBe(200)
    expect(
      db
        .select()
        .from(auditLogs)
        .all()
        .some((row) => row.action === 'member.role'),
    ).toBe(true)

    // 移除成员 → member.remove
    await app.request(`/api/v1/orgs/studio/members/${memberRow.id}`, {
      method: 'DELETE',
      headers: { cookie: owner },
    })
    expect(
      db
        .select()
        .from(auditLogs)
        .all()
        .some((row) => row.action === 'member.remove'),
    ).toBe(true)
    expect(
      db
        .select()
        .from(orgMembers)
        .where(and(eq(orgMembers.orgId, addLog!.orgId!), eq(orgMembers.userId, memberRow.id)))
        .get(),
    ).toBeUndefined()
  })
})
