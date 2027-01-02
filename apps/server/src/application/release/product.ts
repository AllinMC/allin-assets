import { and, desc, eq } from 'drizzle-orm'
import {
  InvalidRelease,
  planRelease,
  type PlannedFile,
  type Product,
  type ProductSpec,
  type ProductPreview,
} from '@allin-assets/protocol'
import type { AppDb } from '../../infrastructure/db/client'
import { archives, products } from '../../infrastructure/db/schema'
import type { StorageDriver } from '../../infrastructure/storage'
import { stageUploadStream, cleanupStagedUpload } from '../../infrastructure/storage/staging'
import { getOrgMembership } from '../org/membership'
import { hasPermission } from '../../domain/org/permissions'
import { getRepoBySlug } from '../repo/repo'
import { getRevisionByNumber, getTreeEntries } from '../repo/revision'
import { recordAudit } from '../audit/audit'
import { bundleStream } from './bundle'
import { getObjectRecord } from '../object/object'
import { storeStaged } from '../object/upload'

export function listProducts(db: AppDb, orgId: string): Product[] {
  const rows = db
    .select()
    .from(archives)
    .where(eq(archives.orgId, orgId))
    .orderBy(desc(archives.createdAt))
    .all()
  return db
    .select()
    .from(products)
    .where(eq(products.orgId, orgId))
    .orderBy(desc(products.updatedAt))
    .all()
    .map((p) => ({
      spec: JSON.parse(p.spec),
      revision: p.revision,
      updatedAt: p.updatedAt,
      versions: rows
        .filter((r) => r.slug === p.slug)
        .map(({ version, spec, files, size, createdAt, sha256 }) => ({
          version,
          spec: JSON.parse(spec),
          files,
          size,
          createdAt,
          sha256,
        })),
    }))
}
function product(db: AppDb, orgId: string, slug: string) {
  return db
    .select()
    .from(products)
    .where(and(eq(products.orgId, orgId), eq(products.slug, slug)))
    .get()
}
export function archive(db: AppDb, orgId: string, slug: string, version: string) {
  return db
    .select()
    .from(archives)
    .where(and(eq(archives.orgId, orgId), eq(archives.slug, slug), eq(archives.version, version)))
    .get()
}
// 按合并修订展开每个来源。不同仓库也共用同一输出路径空间。
export function planProduct(db: AppDb, orgId: string, spec: ProductSpec) {
  const files: (PlannedFile & { rule: number })[] = []
  const counts: number[] = []
  const paths = new Set<string>(spec.packFormat ? ['pack.mcmeta'] : [])
  const trees = new Map<string, ReturnType<typeof getTreeEntries>>()
  let size = 0
  for (const [index, { repo, revision, ...mapping }] of spec.rules.entries()) {
    const key = repo + '@' + revision
    let tree = trees.get(key)
    if (!tree) {
      const source = getRepoBySlug(db, orgId, repo)
      const snapshot = source && getRevisionByNumber(db, source.id, revision)
      if (!snapshot) throw new InvalidRelease('来源不存在或尚未合并，检查 ' + key)
      tree = getTreeEntries(db, snapshot.id)
      trees.set(key, tree)
    }
    let matches
    try {
      matches = planRelease(tree, [mapping])
    } catch (e) {
      if (e instanceof InvalidRelease)
        throw new InvalidRelease(
          '第 ' + (index + 1) + ' 行 · ' + key + ' · ' + e.message.replace(/^规则 1 /, ''),
        )
      throw e
    }
    counts.push(matches.length)
    for (const file of matches) {
      const path = file.path.normalize('NFC').toLowerCase()
      if (paths.has(path)) throw new InvalidRelease('多个来源写入了同一路径 ' + file.path)
      paths.add(path)
      size += file.size
      if (files.length >= 32768 || size > 1024 ** 3)
        throw new InvalidRelease('每份成品最多 32768 个文件、1 GiB')
      files.push({ ...file, rule: index })
    }
  }
  for (const path of paths)
    for (let i = path.indexOf('/'); i !== -1; i = path.indexOf('/', i + 1)) {
      if (paths.has(path.slice(0, i)))
        throw new InvalidRelease('文件和目录重名 ' + path.slice(0, i))
    }
  if (spec.packFormat && !files.some((f) => f.path.startsWith('assets/')))
    throw new InvalidRelease('Minecraft 资源包需要将文件映射至 assets/命名空间 下')
  files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  const preview: ProductPreview = {
    size,
    counts,
    files: files.length,
    entries: files.map(({ path, source, size, rule }) => ({ path, source, size, rule })),
  }
  return { files, preview }
}
export function saveProduct(
  db: AppDb,
  orgId: string,
  actor: string,
  spec: ProductSpec,
  revision: number,
) {
  planProduct(db, orgId, spec)
  return db.transaction(
    () => {
      const previous = product(db, orgId, spec.slug)
      if ((previous?.revision ?? 0) !== revision) return false
      const next = {
        revision: revision + 1,
        spec: JSON.stringify(spec),
        updatedAt: new Date().toISOString(),
      }
      db.insert(products)
        .values({ ...next, orgId, slug: spec.slug })
        .onConflictDoUpdate({ target: [products.orgId, products.slug], set: next })
        .run()
      recordAudit(db, { orgId, actor, action: 'product.save', target: spec.slug })
      return true
    },
    { behavior: 'immediate' },
  )
}
export async function packageProduct(
  db: AppDb,
  storage: StorageDriver,
  org: string,
  orgId: string,
  actor: string,
  slug: string,
  revision: number,
  version: string,
) {
  const row = product(db, orgId, slug)
  if (!row || row.revision !== revision || archive(db, orgId, slug, version)) return 'conflict'
  const spec: ProductSpec = JSON.parse(row.spec)
  const { files } = planProduct(db, orgId, spec)
  const pack = spec.packFormat
    ? { pack_format: spec.packFormat, description: spec.name }
    : undefined
  const staged = await stageUploadStream(bundleStream(db, storage, orgId, files, pack))
  const check = () => {
    const member = getOrgMembership(db, actor, org)
    return member?.org.id === orgId && hasPermission(member.role, 'submission.review')
      ? member.org
      : null
  }
  try {
    const current = check()
    if (!current) return 'forbidden'
    const object = getObjectRecord(db, orgId, staged.sha256)
    if (!object) {
      const result = await storeStaged(db, storage, current, staged)
      if (result.status === 'quota-object' || result.status === 'quota-storage') return 'quota'
    } else if ((await storage.stat(object.storage))?.size !== staged.size)
      throw new InvalidRelease('归档对象不可用')
    return db.transaction(
      () => {
        if (!check()) return 'forbidden'
        if (product(db, orgId, slug)?.revision !== revision || archive(db, orgId, slug, version))
          return 'conflict'
        db.insert(archives)
          .values({
            orgId,
            slug,
            version,
            spec: row.spec,
            sha256: staged.sha256,
            size: staged.size,
            files: files.length,
            createdAt: new Date().toISOString(),
          })
          .run()
        recordAudit(db, { orgId, actor, action: 'product.archive', target: slug + '@' + version })
        return 'ok'
      },
      { behavior: 'immediate' },
    )
  } finally {
    await cleanupStagedUpload(staged)
  }
}
