import { and, eq, desc, gt } from 'drizzle-orm'
import type { BuildTokenRequest } from '@allin-assets/protocol'
import { newId } from '../../infrastructure/ids'
import { randomToken, sha256Hex } from '../../infrastructure/crypto'
import type { AppDb } from '../../infrastructure/db/client'
import { buildTokens, orgs, repos } from '../../infrastructure/db/schema'
import { recordAudit } from '../audit/audit'
import type { RepoRow } from '../repo/repo'

function scope(repo: RepoRow) {
  return and(eq(buildTokens.orgId, repo.orgId), eq(buildTokens.repoId, repo.id))
}

export function listBuildTokens(db: AppDb, repo: RepoRow) {
  const { id, name, expiresAt, createdAt, createdBy, lastUsedAt, lastVersion } = buildTokens
  return db
    .select({ id, name, expiresAt, createdAt, createdBy, lastUsedAt, lastVersion })
    .from(buildTokens)
    .where(scope(repo))
    .orderBy(desc(createdAt))
    .all()
}

export function issueBuildToken(db: AppDb, repo: RepoRow, user: string, input: BuildTokenRequest) {
  const token = 'aar_' + randomToken()
  const now = Date.now()
  const details = {
    id: newId(),
    lastUsedAt: null,
    lastVersion: null,
    name: input.name,
    createdAt: new Date(now).toISOString(),
    createdBy: user,
    expiresAt: new Date(now + input.days * 86400000).toISOString(),
  }
  db.transaction(() => {
    db.insert(buildTokens)
      .values({ ...details, orgId: repo.orgId, repoId: repo.id, tokenHash: sha256Hex(token) })
      .run()
    recordAudit(db, {
      orgId: repo.orgId,
      actor: user,
      action: 'release.token.create',
      target: details.id,
    })
  })
  return { ...details, token }
}

export function revokeBuildToken(db: AppDb, repo: RepoRow, user: string, id: string) {
  return db.transaction(
    () => {
      const row = db
        .delete(buildTokens)
        .where(and(scope(repo), eq(buildTokens.id, id)))
        .returning({ id: buildTokens.id })
        .get()
      if (!row) return false
      recordAudit(db, {
        orgId: repo.orgId,
        actor: user,
        action: 'release.token.revoke',
        target: id,
      })
      return true
    },
    { behavior: 'immediate' },
  )
}

/** 机器身份不解析为用户，只允许在匹配的下载路由解析仓库。 */
export function buildRepo(db: AppDb, org: string, repo: string, token: string) {
  return db
    .select({ repo: repos, tokenId: buildTokens.id })
    .from(buildTokens)
    .innerJoin(orgs, eq(orgs.id, buildTokens.orgId))
    .innerJoin(repos, and(eq(repos.id, buildTokens.repoId), eq(repos.orgId, buildTokens.orgId)))
    .where(
      and(
        eq(orgs.slug, org),
        eq(repos.slug, repo),
        eq(buildTokens.tokenHash, sha256Hex(token)),
        gt(buildTokens.expiresAt, new Date().toISOString()),
      ),
    )
    .get()
}

/** 打开对象可能需要网络请求。开始传输前重新确认令牌依然有效。 */
export function recordBuildRead(db: AppDb, repo: RepoRow, id: string, version: string) {
  const now = new Date().toISOString()
  return db
    .update(buildTokens)
    .set({ lastUsedAt: now, lastVersion: version })
    .where(and(scope(repo), eq(buildTokens.id, id), gt(buildTokens.expiresAt, now)))
    .returning({ id: buildTokens.id })
    .get()
}
