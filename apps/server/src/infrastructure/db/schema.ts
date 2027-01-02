import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core'

/** 组织（租户） */
export const orgs = sqliteTable('orgs', {
  id: text('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  /** 单对象大小上限（字节）；NULL 表示不限 */
  quotaObjectSize: integer('quota_object_size'),
  /** 容量空间上限（字节）；NULL 表示不限 */
  quotaStorage: integer('quota_storage'),
  createdAt: text('created_at').notNull(),
})

/** 平台配置（注册开关、默认组织配额等） */
export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
})

/** 用户端账号 */
export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  passwordHash: text('password_hash').notNull(),
  createdAt: text('created_at').notNull(),
})

/** 组织成员（组织内角色） */
export const orgMembers = sqliteTable('org_members', {
  orgId: text('org_id').notNull(),
  userId: text('user_id').notNull(),
  role: text('role').notNull(),
})

/** 资产仓库 */
export const repos = sqliteTable('repos', {
  id: text('id').primaryKey(),
  orgId: text('org_id').notNull(),
  slug: text('slug').notNull(),
  name: text('name').notNull(),
  /** 下一个修订号（原子自增） */
  nextRevision: integer('next_revision').notNull().default(1),
  createdAt: text('created_at').notNull(),
})

/** 修订（每仓库自增编号） */
export const revisions = sqliteTable('revisions', {
  id: text('id').primaryKey(),
  repoId: text('repo_id').notNull(),
  number: integer('number').notNull(),
  message: text('message').notNull(),
  authorId: text('author_id').notNull(),
  createdAt: text('created_at').notNull(),
})

/** 某个修订下的路径树 */
export const treeEntries = sqliteTable('tree_entries', {
  revisionId: text('revision_id').notNull(),
  path: text('path').notNull(),
  kind: text('kind').notNull(),
  sha256: text('sha256').notNull(),
  size: integer('size').notNull(),
})

/** 内容寻址对象（按组织隔离：同一 sha256 在不同组织各存一份） */
export const objects = sqliteTable(
  'objects',
  {
    orgId: text('org_id').notNull(),
    sha256: text('sha256').notNull(),
    size: integer('size').notNull(),
    /** 对象在存储后端里的键（如 orgs/{orgId}/objects/{ab}/{cd}/{sha256}） */
    storage: text('storage').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.orgId, table.sha256] })],
)

/** 审批单 */
export const submissions = sqliteTable('submissions', {
  id: text('id').primaryKey(),
  repoId: text('repo_id').notNull(),
  authorId: text('author_id').notNull(),
  title: text('title').notNull(),
  description: text('description'),
  status: text('status').notNull(),
  baseRevision: integer('base_revision').notNull(),
  createdAt: text('created_at').notNull(),
})

/** 审批单的变更列表 */
export const submissionChanges = sqliteTable('submission_changes', {
  submissionId: text('submission_id').notNull(),
  path: text('path').notNull(),
  action: text('action').notNull(),
  sha256: text('sha256'),
})

/** 评审记录 */
export const reviews = sqliteTable('reviews', {
  id: text('id').primaryKey(),
  submissionId: text('submission_id').notNull(),
  reviewerId: text('reviewer_id').notNull(),
  verdict: text('verdict').notNull(),
  comment: text('comment'),
  createdAt: text('created_at').notNull(),
})

/** 文件锁（路径级独占） */
export const locks = sqliteTable('locks', {
  id: text('id').primaryKey(),
  repoId: text('repo_id').notNull(),
  path: text('path').notNull(),
  holderId: text('holder_id').notNull(),
  expiresAt: text('expires_at').notNull(),
})

/** CLI 个人访问令牌 */
export const tokens = sqliteTable('tokens', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  name: text('name').notNull(),
  tokenHash: text('token_hash').notNull(),
  expiresAt: text('expires_at'),
  createdAt: text('created_at').notNull(),
})

/** 用户端 Web 会话 */
export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull(),
})

/** 管理端独立用户体系：管理员账号 */
export const adminUsers = sqliteTable('admin_users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  displayName: text('display_name').notNull(),
  passwordHash: text('password_hash').notNull(),
  createdAt: text('created_at').notNull(),
})

/** 管理端独立用户体系：管理员会话 */
export const adminSessions = sqliteTable('admin_sessions', {
  id: text('id').primaryKey(),
  adminUserId: text('admin_user_id').notNull(),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull(),
})

/** 审计日志 */
export const auditLogs = sqliteTable('audit_logs', {
  id: text('id').primaryKey(),
  orgId: text('org_id'),
  actor: text('actor').notNull(),
  action: text('action').notNull(),
  target: text('target'),
  result: text('result').notNull().default('success'),
  detail: text('detail'),
  createdAt: text('created_at').notNull(),
})

/** 版本只绑定已合并的修订和经校验的归档对象，不提供覆盖入口。 */
export const releases = sqliteTable(
  'releases',
  {
    orgId: text('org_id').notNull(),
    repoId: text('repo_id').notNull(),
    version: text('version').notNull(),
    revision: integer('revision').notNull(),
    recipe: text('recipe').notNull(),
    rulesJson: text('rules_json'),
    sha256: text('sha256').notNull(),
    size: integer('size').notNull(),
    files: integer('files').notNull(),
    createdBy: text('created_by').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [primaryKey({ columns: [table.orgId, table.repoId, table.version] })],
)

/** 仅用于读取指定仓库的已发行包，和个人令牌分表。 */
export const buildTokens = sqliteTable('build_tokens', {
  lastUsedAt: text('last_used_at'),
  lastVersion: text('last_version'),
  id: text('id').primaryKey(),
  orgId: text('org_id').notNull(),
  repoId: text('repo_id').notNull(),
  name: text('name').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: text('expires_at').notNull(),
  createdBy: text('created_by').notNull(),
  createdAt: text('created_at').notNull(),
})

export const drafts = sqliteTable(
  'workspace_drafts',
  {
    orgId: text('org_id').notNull(),
    repoId: text('repo_id').notNull(),
    userId: text('user_id').notNull(),
    version: integer('version').notNull(),
    size: integer('size').notNull(),
    manifest: text('manifest').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.repoId, t.userId] })],
)
export const products = sqliteTable(
  'delivery_products',
  {
    orgId: text('org_id').notNull(),
    slug: text('slug').notNull(),
    spec: text('spec').notNull(),
    revision: integer('revision').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.slug] })],
)
export const archives = sqliteTable(
  'delivery_archives',
  {
    orgId: text('org_id').notNull(),
    slug: text('slug').notNull(),
    spec: text('spec').notNull(),
    version: text('version').notNull(),
    sha256: text('sha256').notNull(),
    size: integer('size').notNull(),
    files: integer('files').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.slug, t.version] })],
)

// 只给内容确认为 Blockbench 工程的对象加标记。无需逐个下载 JSON 来过滤模型。
export const modelObjects = sqliteTable(
  'model_objects',
  {
    orgId: text('org_id').notNull(),
    sha256: text('sha256').notNull(),
  },
  (t) => [primaryKey({ columns: [t.orgId, t.sha256] })],
)
