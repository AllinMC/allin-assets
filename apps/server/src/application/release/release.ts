import { createHash } from 'node:crypto'
import { and, desc, eq } from 'drizzle-orm'
import type { PublishRelease, ReleaseInfo } from '@allin-assets/protocol'
import { InvalidRelease, RECIPE, packTextures } from '../../domain/release/recipe'
import type { AppDb } from '../../infrastructure/db/client'
import { releases } from '../../infrastructure/db/schema'
import type { StorageDriver } from '../../infrastructure/storage'
import type { RepoRow } from '../repo/repo'
import { getRevisionByNumber, getTreeEntries } from '../repo/revision'
import { getObjectRecord } from '../object/object'
import { storeStaged } from '../object/upload'
import { stageUploadStream, cleanupStagedUpload } from '../../infrastructure/storage/staging'
import { bundleStream } from './bundle'
import { planRelease, BUNDLE, bundleRulesSchema, type SnapshotFile } from '@allin-assets/protocol'
import { recordAudit } from '../audit/audit'
import { getOrgMembership } from '../org/membership'
import { hasPermission } from '../../domain/org/permissions'

type Row = typeof releases.$inferSelect
function scope(repo: RepoRow) {
  return and(eq(releases.orgId, repo.orgId), eq(releases.repoId, repo.id))
}

export function releaseByVersion(db: AppDb, repo: RepoRow, version: string) {
  return db
    .select()
    .from(releases)
    .where(and(scope(repo), eq(releases.version, version)))
    .get()
}
export function listReleases(db: AppDb, repo: RepoRow, org: string) {
  return db
    .select()
    .from(releases)
    .where(scope(repo))
    .orderBy(desc(releases.createdAt))
    .all()
    .map((row) => describeRelease(row, org, repo.slug))
}

export function describeRelease(row: Row, org: string, repo: string): ReleaseInfo {
  const { version, revision, sha256, size, files, createdBy, createdAt } = row
  const group = 'top.wcpe.allinassets.' + org
  const downloadPath =
    '/api/v1/orgs/' +
    org +
    '/repos/' +
    repo +
    '/maven/' +
    group.replaceAll('.', '/') +
    '/' +
    repo +
    '/' +
    version +
    '/' +
    repo +
    '-' +
    version +
    '.zip'
  return {
    version,
    revision,
    sha256,
    size,
    files,
    createdBy,
    createdAt,
    recipe: row.recipe === BUNDLE ? BUNDLE : RECIPE,
    ...(row.rulesJson ? { rules: bundleRulesSchema.parse(JSON.parse(row.rulesJson)) } : {}),
    group,
    artifact: repo,
    downloadPath,
  }
}

function digest(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest('hex')
}

/** 只取固定修订，一律从已合并快照和本组织的对象生成。存储 IO 不占用 SQLite 写锁。 */
export async function publishRelease(
  db: AppDb,
  storage: StorageDriver,
  repo: RepoRow,
  org: string,
  user: string,
  input: PublishRelease,
) {
  const revision = getRevisionByNumber(db, repo.id, input.revision)
  if (!revision) return 'missing'
  if (releaseByVersion(db, repo, input.version)) return 'exists'
  const entries = getTreeEntries(db, revision.id)
  const selected = planRelease(entries, input.rules)
  const stream = input.rules
    ? bundleStream(db, storage, repo.orgId, selected)
    : await legacyStream(
        db,
        storage,
        repo.orgId,
        selected.map(({ path, sha256, size }) => ({ path, sha256, size })),
      )
  const staged = await stageUploadStream(stream)
  const { sha256, size } = staged
  try {
    const membership = getOrgMembership(db, user, org)
    if (!membership || !hasPermission(membership.role, 'submission.review')) return 'forbidden'
    const existing = getObjectRecord(db, repo.orgId, sha256)
    if (!existing) {
      const uploaded = await storeStaged(db, storage, membership.org, staged)
      if (uploaded.status === 'quota-object' || uploaded.status === 'quota-storage') return 'quota'
    } else if ((await storage.stat(existing.storage))?.size !== size) {
      throw new InvalidRelease('已有归档对象不可用')
    }
  } finally {
    await cleanupStagedUpload(staged)
  }
  return db.transaction(
    () => {
      if (releaseByVersion(db, repo, input.version)) return 'exists'
      const current = getOrgMembership(db, user, org)
      if (!current || !hasPermission(current.role, 'submission.review')) return 'forbidden'
      const row: Row = {
        orgId: repo.orgId,
        repoId: repo.id,
        revision: input.revision,
        version: input.version,
        recipe: input.rules ? BUNDLE : RECIPE,
        rulesJson: input.rules ? JSON.stringify(input.rules) : null,
        sha256,
        size,
        files: selected.length,
        createdBy: user,
        createdAt: new Date().toISOString(),
      }
      db.insert(releases).values(row).run()
      recordAudit(db, {
        orgId: repo.orgId,
        actor: user,
        action: 'release.publish',
        target: repo.id + '@' + row.version,
      })
      return describeRelease(row, org, repo.slug)
    },
    { behavior: 'immediate' },
  )
}

async function legacyStream(
  db: AppDb,
  storage: StorageDriver,
  orgId: string,
  selected: SnapshotFile[],
) {
  const contents: Record<string, Uint8Array> = {}
  for (const entry of selected) {
    const object = getObjectRecord(db, orgId, entry.sha256)
    if (!object || object.size !== entry.size)
      throw new InvalidRelease('缺少对应对象：' + entry.path)
    const stream = await storage.get(object.storage)
    if (!stream) throw new InvalidRelease('缺少原始文件：' + entry.path)
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer())
    if (bytes.length !== entry.size || digest(bytes) !== entry.sha256)
      throw new InvalidRelease('文件摘要不符：' + entry.path)
    if (entry.path.endsWith('.png')) {
      if (
        bytes.length < 33 ||
        Buffer.from(bytes.subarray(0, 8)).toString('hex') !== '89504e470d0a1a0a' ||
        Buffer.from(bytes.subarray(12, 16)).toString() !== 'IHDR'
      )
        throw new InvalidRelease('PNG 文件头无效：' + entry.path)
    } else {
      try {
        const meta = JSON.parse(new TextDecoder().decode(bytes))
        if (!meta || Array.isArray(meta) || typeof meta !== 'object') throw Error()
      } catch {
        throw new InvalidRelease('贴图元数据无效：' + entry.path)
      }
    }
    contents[entry.path] = bytes
  }
  const archive = packTextures(selected, contents)

  return new Blob([Uint8Array.from(archive)]).stream()
}
