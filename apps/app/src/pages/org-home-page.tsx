import { useQuery } from '@tanstack/react-query'
import {
  ArrowRight,
  Boxes,
  ChevronRight,
  Gauge,
  KeyRound,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api, ApiError } from '@allin-assets/api-client'
import { Badge, BlurFade, Button } from '@allin-assets/ui'
import { MembersDialog } from '@/components/members-dialog'
import { TokenDialog } from '@/components/token-dialog'
import { formatBytes } from '@/lib/format'
import { can, ROLE_LABEL } from '@/lib/permissions'

const QUOTA_NULL = '不限'

function quotaText(value: number | null | undefined): string {
  if (value === undefined) return '—'
  if (value === null) return QUOTA_NULL
  return formatBytes(value)
}

function letterOf(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || '?'
}

type OrgTab = 'overview' | 'repositories' | 'people' | 'settings'

/** 组织首页：GitHub 组织页风格（默认入口），含组织资料、标签页、仓库 / 成员与页内组织设置 */
export function OrgHomePage() {
  const { org = '' } = useParams()
  const [searchParams] = useSearchParams()
  const rawTab = searchParams.get('tab')
  const tab: OrgTab =
    rawTab === 'repositories'
      ? 'repositories'
      : rawTab === 'people'
        ? 'people'
        : rawTab === 'settings'
          ? 'settings'
          : 'overview'
  const [repoQuery, setRepoQuery] = useState('')
  const [membersOpen, setMembersOpen] = useState(false)
  const [tokensOpen, setTokensOpen] = useState(false)

  const orgQuery = useQuery({
    queryKey: ['org', org],
    queryFn: () => api.org(org),
    enabled: !!org,
  })
  const reposQuery = useQuery({
    queryKey: ['repos', org],
    queryFn: () => api.repos(org),
    enabled: !!org,
  })
  const membersQuery = useQuery({
    queryKey: ['members', org],
    queryFn: () => api.members(org),
    enabled: !!org,
  })
  const orgData = orgQuery.data
  const role = orgData?.role ?? null
  const repos = reposQuery.data?.items ?? []
  const members = membersQuery.data?.items ?? []
  const filteredRepos = useMemo(() => {
    const query = repoQuery.trim().toLowerCase()
    if (!query) return repos
    return repos.filter(
      (repo) => repo.name.toLowerCase().includes(query) || repo.slug.toLowerCase().includes(query),
    )
  }, [repos, repoQuery])

  if (orgQuery.isLoading) {
    return (
      <main className="ide-center">
        <div className="ide-editor">
          <div className="ide-page">
            <span className="ide-hint">正在加载组织首页…</span>
          </div>
        </div>
      </main>
    )
  }

  if (orgQuery.isError || !orgData) {
    const notFound = orgQuery.error instanceof ApiError && orgQuery.error.status === 404
    return (
      <main className="ide-center">
        <div className="ide-editor">
          <div className="ide-page">
            <p className="text-sm text-destructive">
              {notFound
                ? '组织不存在，或你没有访问权限'
                : (orgQuery.error as Error | null)?.message}
            </p>
            <p className="ide-hint" style={{ marginTop: 8 }}>
              <Link to="/" style={{ color: 'var(--ide-link)' }}>
                ← 返回首页
              </Link>
            </p>
          </div>
        </div>
      </main>
    )
  }

  const orgInfo = orgData.org
  const canManage = role ? can(role, 'member.manage') : false

  const renderRepoList = () => (
    <>
      <div className="gh-repo-toolbar">
        <label className="gh-search">
          <Search size={14} />
          <input
            value={repoQuery}
            onChange={(event) => setRepoQuery(event.target.value)}
            placeholder="查找仓库…"
            aria-label="查找仓库"
          />
        </label>
      </div>
      <div className="gh-repo-list">
        {reposQuery.isLoading ? (
          <div className="gh-empty">正在加载仓库…</div>
        ) : filteredRepos.length === 0 ? (
          <div className="gh-empty">
            {repos.length === 0 ? '这个组织还没有仓库' : '没有匹配的仓库'}
          </div>
        ) : (
          filteredRepos.map((repo) => (
            <Link
              key={repo.id}
              to={`/${org}/${repo.slug}`}
              className="gh-repo-row"
              aria-label={`打开仓库 ${repo.name}`}
            >
              <span className="gh-repo-row-icon">
                <Boxes size={15} />
              </span>
              <span className="gh-repo-row-main">
                <span className="gh-repo-row-name">
                  {repo.name}
                  <Badge variant="outline" className="ide-rev-chip">
                    r{repo.latestRevision}
                  </Badge>
                </span>
                <span className="gh-repo-row-desc">
                  /{org}/{repo.slug} · 最新修订 r{repo.latestRevision}
                </span>
              </span>
              <ArrowRight size={14} className="gh-repo-row-arrow" />
            </Link>
          ))
        )}
      </div>
    </>
  )

  return (
    <main className="ide-center">
      <div className="ide-editor">
        <div className="ide-page gh-org-page">
          <BlurFade>
            <div className="gh-org-head">
              <span className="gh-org-avatar" aria-hidden="true">
                {letterOf(orgInfo.name)}
              </span>
              <div className="gh-org-title-wrap">
                <h1 className="gh-org-name">{orgInfo.name}</h1>
                <div className="gh-org-meta">
                  /{orgInfo.slug}
                  {role ? ` · ${ROLE_LABEL[role]}` : ''}
                  {membersQuery.isLoading ? '' : ` · ${members.length} 名成员`}
                </div>
              </div>
              <div className="gh-org-actions">
                <Button asChild size="sm" variant="outline">
                  <Link to={`/${org}?tab=settings`}>
                    <Settings size={13} /> 组织设置
                  </Link>
                </Button>
              </div>
            </div>
          </BlurFade>

          <BlurFade delay={0.04}>
            <nav className="gh-org-tabs" aria-label="组织导航">
              <Link
                to={`/${org}`}
                className={`gh-org-tab${tab === 'overview' ? ' on' : ''}`}
                aria-current={tab === 'overview' ? 'page' : undefined}
              >
                概览
              </Link>
              <Link
                to={`/${org}?tab=repositories`}
                className={`gh-org-tab${tab === 'repositories' ? ' on' : ''}`}
                aria-current={tab === 'repositories' ? 'page' : undefined}
              >
                仓库 <span>{repos.length}</span>
              </Link>
              <Link
                to={`/${org}?tab=people`}
                className={`gh-org-tab${tab === 'people' ? ' on' : ''}`}
                aria-current={tab === 'people' ? 'page' : undefined}
              >
                成员 <span>{membersQuery.isLoading ? '…' : members.length}</span>
              </Link>
              <Link
                to={`/${org}?tab=settings`}
                className={`gh-org-tab${tab === 'settings' ? ' on' : ''}`}
                aria-current={tab === 'settings' ? 'page' : undefined}
              >
                设置
              </Link>
            </nav>
          </BlurFade>

          {tab === 'settings' ? (
            <div className="gh-org-settings">
              <BlurFade className="gh-settings-card">
                <div className="gh-settings-head">
                  <span className="gh-settings-icon">
                    <SlidersHorizontal size={15} />
                  </span>
                  <div>
                    <h2>一般情况</h2>
                    <p>当前组织的基础信息与我的角色。</p>
                  </div>
                </div>
                <div className="ov-data-kv">
                  <div>
                    <span>组织名称</span>
                    <b>{orgInfo.name}</b>
                  </div>
                  <div>
                    <span>Slug</span>
                    <b>/{orgInfo.slug}</b>
                  </div>
                  <div>
                    <span>我的角色</span>
                    <b>{role ? ROLE_LABEL[role] : '—'}</b>
                  </div>
                  <div>
                    <span>成员数量</span>
                    <b>{membersQuery.isLoading ? '…' : `${members.length} 人`}</b>
                  </div>
                </div>
              </BlurFade>

              <BlurFade className="gh-settings-card" delay={0.04}>
                <div className="gh-settings-head">
                  <span className="gh-settings-icon">
                    <Gauge size={15} />
                  </span>
                  <div>
                    <h2>配额与用量</h2>
                    <p>组织的单对象、存储容量限制与当前用量。</p>
                  </div>
                </div>
                <div className="ov-data-kv">
                  <div>
                    <span>单对象上限</span>
                    <b>{quotaText(orgInfo.quotaObjectSize)}</b>
                  </div>
                  <div>
                    <span>存储容量上限</span>
                    <b>{quotaText(orgInfo.quotaStorage)}</b>
                  </div>
                  <div>
                    <span>已用存储</span>
                    <b>{orgData?.usage ? formatBytes(orgData.usage.storageUsed) : '…'}</b>
                  </div>
                  <div>
                    <span>对象数量</span>
                    <b>{orgData?.usage ? `${orgData.usage.objectCount} 个` : '…'}</b>
                  </div>
                </div>
                <div className="gh-settings-note">
                  超出配额的上传会在服务端被拒绝（403 QUOTA_EXCEEDED）。
                </div>
              </BlurFade>

              <BlurFade className="gh-settings-card gh-settings-card--wide" delay={0.08}>
                <div className="gh-settings-head">
                  <span className="gh-settings-icon">
                    <Users size={15} />
                  </span>
                  <div>
                    <h2>成员与权限</h2>
                    <p>查看组织成员、角色与成员管理入口。</p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="gh-settings-action"
                    onClick={() => setMembersOpen(true)}
                  >
                    <Users size={13} /> 成员管理
                  </Button>
                </div>
                <div className="gh-member-list">
                  {membersQuery.isLoading ? (
                    <div className="gh-empty">正在加载成员…</div>
                  ) : members.length === 0 ? (
                    <div className="gh-empty">还没有成员</div>
                  ) : (
                    members.map((member) => (
                      <div className="set-member-row" key={member.userId}>
                        <span className="set-member-avatar">
                          {member.displayName.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="set-member-main">
                          <b>{member.displayName}</b>
                          <span>{member.email}</span>
                        </span>
                        <Badge variant="outline">{ROLE_LABEL[member.role]}</Badge>
                      </div>
                    ))
                  )}
                </div>
              </BlurFade>

              <BlurFade className="gh-settings-card" delay={0.12}>
                <div className="gh-settings-head">
                  <span className="gh-settings-icon">
                    <ShieldCheck size={15} />
                  </span>
                  <div>
                    <h2>使用与限制</h2>
                    <p>查看当前角色在组织内的权限边界。</p>
                  </div>
                </div>
                <div className="ov-data-kv">
                  <div>
                    <span>当前角色</span>
                    <b>{role ? ROLE_LABEL[role] : '—'}</b>
                  </div>
                  <div>
                    <span>仓库写入</span>
                    <b>{role ? (can(role, 'repo.write') ? '允许' : '不允许') : '—'}</b>
                  </div>
                  <div>
                    <span>审批与合并</span>
                    <b>{role ? (can(role, 'submission.review') ? '允许' : '不允许') : '—'}</b>
                  </div>
                  <div>
                    <span>成员管理</span>
                    <b>{role ? (can(role, 'member.manage') ? '允许' : '不允许') : '—'}</b>
                  </div>
                  <div>
                    <span>强制解锁</span>
                    <b>{role ? (can(role, 'lock.force') ? '允许' : '不允许') : '—'}</b>
                  </div>
                </div>
              </BlurFade>

              <BlurFade className="gh-settings-card" delay={0.16}>
                <div className="gh-settings-head">
                  <span className="gh-settings-icon">
                    <KeyRound size={15} />
                  </span>
                  <div>
                    <h2>访问令牌</h2>
                    <p>管理 CLI 与外部脚本使用的个人访问令牌，明文仅创建时显示一次。</p>
                  </div>
                </div>
                <div className="gh-settings-actions">
                  <Button size="sm" variant="outline" onClick={() => setTokensOpen(true)}>
                    <KeyRound size={13} /> 打开访问令牌
                  </Button>
                </div>
              </BlurFade>
            </div>
          ) : (
            <div className="gh-org-layout">
              <div className="gh-org-main">
                {tab === 'overview' && (
                  <>
                    {repos.length > 0 && (
                      <BlurFade delay={0.06}>
                        <section className="gh-section">
                          <div className="gh-section-head">
                            <h2>热门仓库</h2>
                          </div>
                          <div className="gh-repo-cards">
                            {repos.slice(0, 2).map((repo) => (
                              <Link
                                key={repo.id}
                                to={`/${org}/${repo.slug}`}
                                className="gh-repo-card"
                              >
                                <div className="gh-repo-card-head">
                                  <span className="ov-repo-ic">
                                    <Boxes size={14} />
                                  </span>
                                  <Badge variant="outline" className="ide-rev-chip">
                                    r{repo.latestRevision}
                                  </Badge>
                                </div>
                                <div className="gh-repo-card-name">{repo.name}</div>
                                <div className="gh-repo-card-slug">
                                  /{org}/{repo.slug}
                                </div>
                                <div className="gh-repo-card-foot">
                                  <span>最新修订 r{repo.latestRevision}</span>
                                  <ArrowRight size={13} />
                                </div>
                              </Link>
                            ))}
                          </div>
                        </section>
                      </BlurFade>
                    )}
                    <BlurFade delay={0.09}>
                      <section className="gh-section">
                        <div className="gh-section-head">
                          <h2>仓库</h2>
                          <span>{repos.length} 个仓库</span>
                        </div>
                        {renderRepoList()}
                      </section>
                    </BlurFade>
                  </>
                )}

                {tab === 'repositories' && (
                  <BlurFade delay={0.06}>
                    <section className="gh-section">
                      <div className="gh-section-head">
                        <h2>仓库</h2>
                        <span>{repos.length} 个仓库</span>
                      </div>
                      {renderRepoList()}
                    </section>
                  </BlurFade>
                )}

                {tab === 'people' && (
                  <BlurFade delay={0.06}>
                    <section className="gh-section">
                      <div className="gh-section-head">
                        <h2>成员</h2>
                        <Button size="sm" variant="outline" onClick={() => setMembersOpen(true)}>
                          <Users size={13} /> 成员管理
                        </Button>
                      </div>
                      <div className="gh-member-list">
                        {membersQuery.isLoading ? (
                          <div className="gh-empty">正在加载成员…</div>
                        ) : members.length === 0 ? (
                          <div className="gh-empty">还没有成员</div>
                        ) : (
                          members.map((member) => (
                            <div className="set-member-row" key={member.userId}>
                              <span className="set-member-avatar">
                                {member.displayName.slice(0, 1).toUpperCase()}
                              </span>
                              <span className="set-member-main">
                                <b>{member.displayName}</b>
                                <span>{member.email}</span>
                              </span>
                              <Badge variant="outline">{ROLE_LABEL[member.role]}</Badge>
                            </div>
                          ))
                        )}
                      </div>
                    </section>
                  </BlurFade>
                )}
              </div>

              <aside className="gh-org-aside" aria-label="组织信息">
                <BlurFade delay={0.08}>
                  <section className="gh-aside-card">
                    <h2>组织信息</h2>
                    <div className="ov-data-kv">
                      <div>
                        <span>组织</span>
                        <b>{orgInfo.name}</b>
                      </div>
                      <div>
                        <span>我的角色</span>
                        <b>{role ? ROLE_LABEL[role] : '—'}</b>
                      </div>
                      <div>
                        <span>成员</span>
                        <b>{membersQuery.isLoading ? '…' : `${members.length} 人`}</b>
                      </div>
                      <div>
                        <span>单对象上限</span>
                        <b>{quotaText(orgInfo.quotaObjectSize)}</b>
                      </div>
                      <div>
                        <span>存储容量上限</span>
                        <b>{quotaText(orgInfo.quotaStorage)}</b>
                      </div>
                    </div>
                  </section>
                </BlurFade>
                <BlurFade delay={0.11}>
                  <section className="gh-aside-card">
                    <h2>成员</h2>
                    <div className="gh-avatar-stack">
                      {members.slice(0, 8).map((member) => (
                        <span
                          className="gh-avatar-item"
                          key={member.userId}
                          title={member.displayName}
                        >
                          {member.displayName.slice(0, 1).toUpperCase()}
                        </span>
                      ))}
                      {members.length === 0 && <span className="gh-aside-empty">还没有成员</span>}
                    </div>
                    <Button size="sm" variant="outline" onClick={() => setMembersOpen(true)}>
                      <Users size={13} /> 管理成员
                    </Button>
                  </section>
                </BlurFade>
                <BlurFade delay={0.14}>
                  <section className="gh-aside-card">
                    <h2>快速入口</h2>
                    <Link className="gh-aside-link" to={`/${org}?tab=settings`}>
                      组织设置 <ChevronRight size={13} />
                    </Link>
                    {repos[0] && (
                      <Link className="gh-aside-link" to={`/${org}/${repos[0].slug}`}>
                        最近仓库 <ChevronRight size={13} />
                      </Link>
                    )}
                  </section>
                </BlurFade>
              </aside>
            </div>
          )}
        </div>
      </div>

      <MembersDialog
        open={membersOpen}
        onOpenChange={setMembersOpen}
        org={org}
        canManage={canManage}
      />
      <TokenDialog open={tokensOpen} onOpenChange={setTokensOpen} />
    </main>
  )
}
