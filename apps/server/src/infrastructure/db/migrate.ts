import type { Database } from 'bun:sqlite'

/**
 * 建表 SQL（幂等）。
 * 当前为 M1 骨架：包含架构数据模型里的全部核心表。
 */
const MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS model_objects (
 org_id TEXT NOT NULL, sha256 TEXT NOT NULL, PRIMARY KEY(org_id,sha256)
);
CREATE TABLE IF NOT EXISTS workspace_drafts (
 org_id TEXT NOT NULL, repo_id TEXT NOT NULL,user_id TEXT NOT NULL,version INTEGER NOT NULL,
 size INTEGER NOT NULL,manifest TEXT NOT NULL,updated_at TEXT NOT NULL,
 PRIMARY KEY (org_id,repo_id,user_id)
);
CREATE TABLE IF NOT EXISTS delivery_products (
 org_id TEXT NOT NULL,slug TEXT NOT NULL,spec TEXT NOT NULL,revision INTEGER NOT NULL,updated_at TEXT NOT NULL,
 PRIMARY KEY (org_id,slug)
);
CREATE TABLE IF NOT EXISTS delivery_archives (
 org_id TEXT NOT NULL,slug TEXT NOT NULL,spec TEXT NOT NULL,version TEXT NOT NULL,sha256 TEXT NOT NULL,
 size INTEGER NOT NULL,files INTEGER NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY (org_id,slug,version)
);

CREATE TABLE IF NOT EXISTS orgs (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  quota_object_size INTEGER,
  quota_storage INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS org_members (
  org_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  PRIMARY KEY (org_id, user_id)
);

CREATE TABLE IF NOT EXISTS repos (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  next_revision INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  UNIQUE (org_id, slug)
);

CREATE TABLE IF NOT EXISTS revisions (
  id TEXT PRIMARY KEY,
  repo_id TEXT NOT NULL,
  number INTEGER NOT NULL,
  message TEXT NOT NULL,
  author_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (repo_id, number)
);

CREATE TABLE IF NOT EXISTS releases (
  org_id TEXT NOT NULL,
  repo_id TEXT NOT NULL,
  version TEXT NOT NULL,
  revision INTEGER NOT NULL,
  recipe TEXT NOT NULL,
  rules_json TEXT,
  sha256 TEXT NOT NULL,
  size INTEGER NOT NULL,
  files INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (org_id, repo_id, version)
);

CREATE TABLE IF NOT EXISTS build_tokens (
  last_used_at TEXT,
  last_version TEXT,
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL,
  repo_id TEXT NOT NULL,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tree_entries (
  revision_id TEXT NOT NULL,
  path TEXT NOT NULL,
  kind TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  size INTEGER NOT NULL,
  PRIMARY KEY (revision_id, path)
);

CREATE TABLE IF NOT EXISTS objects (
  org_id TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  size INTEGER NOT NULL,
  storage TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (org_id, sha256)
);

CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  repo_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL,
  base_revision INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS submission_changes (
  submission_id TEXT NOT NULL,
  path TEXT NOT NULL,
  action TEXT NOT NULL,
  sha256 TEXT,
  PRIMARY KEY (submission_id, path)
);

CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  submission_id TEXT NOT NULL,
  reviewer_id TEXT NOT NULL,
  verdict TEXT NOT NULL,
  comment TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS locks (
  id TEXT PRIMARY KEY,
  repo_id TEXT NOT NULL,
  path TEXT NOT NULL,
  holder_id TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  expires_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  id TEXT PRIMARY KEY,
  admin_user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  org_id TEXT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT,
  result TEXT NOT NULL DEFAULT 'success',
  detail TEXT,
  created_at TEXT NOT NULL
);
`

/** objects 表（按组织隔离版本）；旧骨架的全局表在 M3 之前没有数据，直接重建 */
const OBJECTS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS objects (
  org_id TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  size INTEGER NOT NULL,
  storage TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (org_id, sha256)
);
`

/** M3 迁移：把旧的全局 objects 表重建为按组织隔离（(org_id, sha256) 主键） */
function migrateObjectsTable(sqlite: Database) {
  const columns = sqlite.query<{ name: string }, []>('PRAGMA table_info(objects)').all()
  if (columns.some((column) => column.name === 'org_id')) return
  // M3 之前没有对象上传入口，旧表必然为空，直接重建即可
  sqlite.exec('DROP TABLE objects')
  sqlite.exec(OBJECTS_TABLE_SQL)
}

/** 执行建表（幂等） */
export function migrate(sqlite: Database) {
  sqlite.exec(MIGRATION_SQL)
  migrateObjectsTable(sqlite)
  const auditColumns = sqlite.query<{ name: string }, []>('PRAGMA table_info(audit_logs)').all()
  if (!auditColumns.some((c) => c.name === 'result'))
    sqlite.exec("ALTER TABLE audit_logs ADD COLUMN result TEXT NOT NULL DEFAULT 'success'")
  if (!auditColumns.some((c) => c.name === 'detail'))
    sqlite.exec('ALTER TABLE audit_logs ADD COLUMN detail TEXT')
  sqlite.exec('CREATE INDEX IF NOT EXISTS audit_time ON audit_logs(created_at DESC, id DESC)')
  const releaseColumns = sqlite.query<{ name: string }, []>('PRAGMA table_info(releases)').all()
  if (!releaseColumns.some((c) => c.name === 'rules_json'))
    sqlite.exec('ALTER TABLE releases ADD COLUMN rules_json TEXT')
  const columns = sqlite.query<{ name: string }, []>('PRAGMA table_info(build_tokens)').all()
  for (const name of ['last_used_at', 'last_version']) {
    if (!columns.some((c) => c.name === name))
      sqlite.exec('ALTER TABLE build_tokens ADD COLUMN ' + name + ' TEXT')
  }
}
