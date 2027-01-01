import { useQuery } from '@tanstack/react-query'
import {
  ArrowRight,
  Box,
  Boxes,
  File,
  FileImage,
  FileText,
  FolderKanban,
  GitBranch,
  Inbox,
  LayoutGrid,
  List,
  Lock,
  Music,
  Search,
  Upload,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import {
  Link,
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom'
import { api, ApiError, objectUrl, type TreeEntry } from '@allin-assets/api-client'
import {
  AnimatedGradientText,
  Badge,
  BlurFade,
  BorderBeam,
  Button,
  DotPattern,
  MagicCard,
  NumberTicker,
  ShimmerButton,
  cn,
} from '@allin-assets/ui'
import { formatBytes, formatTime, isTextPath, previewKind } from '@/lib/format'
import { ROLE_LABEL, can } from '@/lib/permissions'
import { CATEGORY_KEYS, CATEGORY_META, categoryOf, type AssetCat } from '@/lib/repo-explorer'
import { useAssetSelection } from '@/lib/use-asset-selection'
import { RepoReleases } from '@/components/repo/repo-releases'
import { RepoBreadcrumb } from '@/components/repo/repo-breadcrumb'
import { AssetContextMenu } from '@/components/repo/asset-context-menu'
import { LocksDialog } from '@/components/repo/locks-dialog'
import { RepoUploadDialog } from '@/components/repo/repo-upload-dialog'

const EMPTY_ENTRIES: TreeEntry[] = []
const WORKSPACE_QUERY_KEYS = ['view', 'dir', 'file', 'rev', 'commit', 'submission', 'cat']
type RepoTab = 'assets' | 'overview' | 'revisions' | 'releases'

const REPO_TABS: { id: RepoTab; label: string }[] = [
  { id: 'assets', label: '素材库' },
  { id: 'overview', label: '概览' },
  { id: 'revisions', label: '修订记录' },
  { id: 'releases', label: '资源发行' },
]

function baseName(path: string): string {
  return path.split('/').pop() ?? path
}

function dirOf(path: string): string {
  const index = path.lastIndexOf('/')
  return index < 0 ? '' : path.slice(0, index)
}

function AssetGlyph({ path, size = 44 }: { path: string; size?: number }) {
  const kind = previewKind(path)
  if (kind === 'model') return <Box size={size} />
  if (kind === 'audio') return <Music size={size} />
  if (kind === 'image') return <FileImage size={size} />
  if (isTextPath(path)) return <FileText size={size} />
  return <File size={size} />
}

/** 仓库页面：`/:org/:repo`。素材库为默认标签，概览 / 修订记录为同级标签 */
export function RepoOverviewPage() {
  const { org = '', repo = '' } = useParams()
  const location = useLocation()
  const search = new URLSearchParams(location.search)
  const looksLikeWorkspaceLink = WORKSPACE_QUERY_KEYS.some((key) => search.has(key))
  if (looksLikeWorkspaceLink) {
    return <Navigate to={`/${org}/${repo}/assets${location.search}`} replace />
  }
  return <RepoOverviewContent org={org} repo={repo} />
}

function RepoOverviewContent({ org, repo }: { org: string; repo: string }) {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const rawTab = searchParams.get('tab')
  const tab: RepoTab =
    rawTab === 'overview' || rawTab === 'revisions' || rawTab === 'releases' ? rawTab : 'assets'
  const compact = searchParams.get('layout') === 'compact'
  const [assetQuery, setAssetQuery] = useState('')
  const [category, setCategory] = useState<'all' | AssetCat>('all')
  const [uploadOpen, setUploadOpen] = useState(false)
  const [locksOpen, setLocksOpen] = useState(false)

  const repoQuery = useQuery({
    queryKey: ['repo', org, repo],
    queryFn: () => api.repo(org, repo),
    enabled: !!org && !!repo,
  })
  const orgQuery = useQuery({
    queryKey: ['org', org],
    queryFn: () => api.org(org),
    enabled: !!org,
  })
  const latest = repoQuery.data?.repo.latestRevision ?? 0
  const treeQuery = useQuery({
    queryKey: ['tree', org, repo, latest],
    queryFn: () => api.tree(org, repo, latest),
    enabled: !!org && !!repo && latest > 0,
  })
  const commitsQuery = useQuery({
    queryKey: ['commits', org, repo],
    queryFn: () => api.commits(org, repo, 100),
    enabled: !!org && !!repo,
  })
  const submissionsQuery = useQuery({
    queryKey: ['submissions', org, repo],
    queryFn: () => api.submissions(org, repo),
    enabled: !!org && !!repo,
  })
  const locksQuery = useQuery({
    queryKey: ['locks', org, repo],
    queryFn: () => api.locks(org, repo),
    enabled: !!org && !!repo,
  })
  const membersQuery = useQuery({
    queryKey: ['members', org],
    queryFn: () => api.members(org),
    enabled: !!org,
  })
  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me })
  const entries = treeQuery.data?.entries ?? EMPTY_ENTRIES
  const revisions = commitsQuery.data?.items ?? []
  const submissions = submissionsQuery.data?.items ?? []
  const locks = locksQuery.data?.items ?? []
  const lockedPaths = useMemo(() => new Set(locks.map((lock) => lock.path)), [locks])
  const memberNames = useMemo(
    () =>
      new Map(
        (membersQuery.data?.items ?? []).map((member) => [member.userId, member.displayName]),
      ),
    [membersQuery.data],
  )
  const categoryCounts = useMemo(() => {
    const counts: Record<AssetCat, number> = {
      model: 0,
      image: 0,
      audio: 0,
      text: 0,
      other: 0,
    }
    for (const entry of entries) counts[categoryOf(entry.path)] += 1
    return counts
  }, [entries])
  const filteredEntries = useMemo(() => {
    const query = assetQuery.trim().toLowerCase()
    return entries.filter((entry) => {
      if (category !== 'all' && categoryOf(entry.path) !== category) return false
      if (query && !entry.path.toLowerCase().includes(query)) return false
      return true
    })
  }, [entries, assetQuery, category])
  const visibleEntries = useMemo(() => filteredEntries.slice(0, 24), [filteredEntries])
  const selection = useAssetSelection({
    orderedPaths: visibleEntries.map((entry) => entry.path),
    resetKey: `${tab}|${category}|${assetQuery.trim()}|${compact}`,
  })

  const tabHref = (next: RepoTab) => {
    const nextParams = new URLSearchParams(searchParams)
    if (next === 'assets') nextParams.delete('tab')
    else nextParams.set('tab', next)
    const query = nextParams.toString()
    return `/${org}/${repo}${query ? `?${query}` : ''}`
  }
  const layoutHref = (nextCompact: boolean) => {
    const nextParams = new URLSearchParams(searchParams)
    if (nextCompact) nextParams.set('layout', 'compact')
    else nextParams.delete('layout')
    const query = nextParams.toString()
    return `/${org}/${repo}${query ? `?${query}` : ''}`
  }

  if (repoQuery.isLoading || orgQuery.isLoading) {
    return (
      <main className="ide-center">
        <div className="ide-editor">
          <div className="ide-page">
            <span className="ide-hint">正在加载仓库…</span>
          </div>
        </div>
      </main>
    )
  }

  if (repoQuery.isError || orgQuery.isError || !repoQuery.data || !orgQuery.data) {
    const notFound =
      (repoQuery.error instanceof ApiError && repoQuery.error.status === 404) ||
      (orgQuery.error instanceof ApiError && orgQuery.error.status === 404)
    const message = notFound
      ? '仓库不存在，或你没有访问权限'
      : ((repoQuery.error as Error | null)?.message ??
        (orgQuery.error as Error | null)?.message ??
        '加载失败')
    return (
      <main className="ide-center">
        <div className="ide-editor">
          <div className="ide-page">
            <p className="text-sm text-destructive">{message}</p>
            <p className="ide-hint" style={{ marginTop: 8 }}>
              <Link to={`/${org}`} style={{ color: 'var(--ide-link)' }}>
                ← 返回组织首页
              </Link>
            </p>
          </div>
        </div>
      </main>
    )
  }

  const repoData = repoQuery.data.repo
  const orgData = orgQuery.data
  const canWrite = can(orgData.role, 'repo.write')
  const canForceLock = can(orgData.role, 'lock.force')
  const pendingCount = submissions.filter((item) => item.status === 'in_review').length
  const totalBytes = entries.reduce((sum, entry) => sum + entry.size, 0)
  const pathPackages = new Set(
    entries.map((entry) => {
      const index = entry.path.lastIndexOf('/')
      return index < 0 ? '' : entry.path.slice(0, index)
    }),
  ).size
  const latestCommit = revisions.find((revision) => revision.number === latest) ?? revisions[0]
  const workspaceHref = `/${org}/${repo}/assets`
  const fileHref = (path: string) => `${workspaceHref}?view=files&file=${encodeURIComponent(path)}`
  const selectedEntries = selection.selectedPaths
    .map((path) => entries.find((entry) => entry.path === path) ?? null)
    .filter((entry): entry is TreeEntry => entry !== null)
  const contextPrimaryEntry = selection.activePath
    ? (entries.find((entry) => entry.path === selection.activePath) ?? null)
    : null

  return (
    <main className="ide-center">
      <div className="ide-editor">
        <div className="ide-page ov-page">
          <div className="ov-hero">
            <DotPattern
              className="ov-dots text-[var(--ide-muted)]"
              width={22}
              height={22}
              glow
              cr={1}
            />
            <BlurFade>
              <RepoBreadcrumb org={org} repo={repo} repoName={repoData.name} />
              <div className="ov-head">
                <div>
                  <div className="ov-eyebrow">
                    <FolderKanban size={13} /> 仓库
                  </div>
                  <h1 className="ov-title">
                    <AnimatedGradientText
                      className="ov-gradient-title"
                      colorFrom="#3871e1"
                      colorTo="#8b5cf6"
                      speed={0.7}
                    >
                      {repoData.name}
                    </AnimatedGradientText>
                  </h1>
                  <div className="ov-sub">
                    <span className="ov-mono">
                      /{org}/{repo}
                    </span>
                    <span>·</span>
                    <span>{ROLE_LABEL[orgData.role]}</span>
                    <span>·</span>
                    <span>{latest > 0 ? `main @ r${latest}` : '尚无修订'}</span>
                    <span>·</span>
                    <span>{entries.length} 个素材</span>
                  </div>
                </div>
                <ShimmerButton
                  type="button"
                  className="ov-shimmer"
                  background="#3871e1"
                  shimmerColor="#ffffff"
                  shimmerSize="0.08em"
                  shimmerDuration="2.6s"
                  borderRadius="8px"
                  onClick={() => navigate(workspaceHref)}
                >
                  进入仓库资源 <ArrowRight size={14} />
                </ShimmerButton>
              </div>
            </BlurFade>
          </div>

          <nav className="rp-tabs" aria-label="仓库视图" role="tablist">
            {REPO_TABS.map((item) => (
              <Link
                key={item.id}
                to={tabHref(item.id)}
                role="tab"
                aria-selected={tab === item.id}
                className={`rp-tab${tab === item.id ? ' on' : ''}`}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {tab === 'assets' && (
            <div className="rp-tabpanel" key="assets">
              <BlurFade delay={0.03}>
                <div className="rp-toolbar">
                  <div>
                    <h2>仓库内容</h2>
                    <p>按分类筛选素材，点击选择、Ctrl/⌘ 点选、Shift 连选，右键打开操作菜单。</p>
                  </div>
                  <div className="rp-toolbar-right">
                    <label className="rp-search">
                      <Search size={14} />
                      <input
                        value={assetQuery}
                        onChange={(event) => setAssetQuery(event.target.value)}
                        placeholder="搜索素材…"
                        aria-label="搜索素材"
                      />
                    </label>
                    <div className="rp-toolbar-actions">
                      <div className="rp-view-switch" role="group" aria-label="素材视图">
                        <Link
                          to={layoutHref(false)}
                          className={cn('rp-view-btn', !compact && 'on')}
                          aria-current={!compact ? 'true' : undefined}
                        >
                          <LayoutGrid size={13} /> 卡片
                        </Link>
                        <Link
                          to={layoutHref(true)}
                          className={cn('rp-view-btn', compact && 'on')}
                          aria-current={compact ? 'true' : undefined}
                        >
                          <List size={13} /> 紧凑
                        </Link>
                      </div>
                      {canWrite && (
                        <Button
                          type="button"
                          size="sm"
                          className="rp-toolbar-upload"
                          onClick={() => setUploadOpen(true)}
                        >
                          <Upload size={13} /> 上传资源
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
                <div className="rp-filter-row" aria-label="素材分类">
                  <span className="rp-filter-label">分类</span>
                  <button
                    type="button"
                    className={`rp-chip${category === 'all' ? ' on' : ''}`}
                    onClick={() => setCategory('all')}
                  >
                    全部 <b>{entries.length}</b>
                  </button>
                  {CATEGORY_KEYS.filter((key) => categoryCounts[key] > 0).map((key) => (
                    <button
                      key={key}
                      type="button"
                      className={`rp-chip${category === key ? ' on' : ''}`}
                      onClick={() => setCategory(key)}
                    >
                      <span
                        className="ov-cat-dot"
                        style={{ background: CATEGORY_META[key].color }}
                        aria-hidden="true"
                      />
                      {CATEGORY_META[key].label} <b>{categoryCounts[key]}</b>
                    </button>
                  ))}
                </div>
                {entries.length > 0 && (
                  <div className="rp-select-hint">
                    {selection.selectedPaths.length > 0 ? (
                      <>
                        已选择 <b>{selection.selectedPaths.length}</b> 项
                        <button
                          type="button"
                          className="rp-select-clear"
                          onClick={selection.clearSelection}
                        >
                          清除选择
                        </button>
                      </>
                    ) : (
                      '点击选择 · Ctrl/⌘ 点选 · Shift 连选 · ⌘A 全选 · 右键操作'
                    )}
                  </div>
                )}
                <div className="rp-section-head">
                  <div>
                    <h2>{category === 'all' ? '全部素材' : CATEGORY_META[category].label}</h2>
                    <p>
                      {filteredEntries.length} 个素材{compact ? ' · 紧凑视图' : ''}
                    </p>
                  </div>
                  <span className="rp-section-hint">
                    {assetQuery.trim() ? `匹配“${assetQuery.trim()}”` : `最新修订 r${latest}`}
                  </span>
                </div>
              </BlurFade>

              {entries.length === 0 ? (
                <BlurFade delay={0.06}>
                  <div className="rp-empty">
                    <p>这个仓库还没有素材。上传资源并提交审批，评审合并后生成首个修订。</p>
                    <div className="rp-empty-actions">
                      {canWrite && (
                        <Button type="button" size="sm" onClick={() => setUploadOpen(true)}>
                          <Upload size={13} /> 上传并提交
                        </Button>
                      )}
                      <Button asChild size="sm" variant={canWrite ? 'outline' : 'default'}>
                        <Link to={workspaceHref}>进入仓库资源</Link>
                      </Button>
                    </div>
                  </div>
                </BlurFade>
              ) : filteredEntries.length === 0 ? (
                <BlurFade delay={0.06}>
                  <div className="rp-empty">没有匹配的素材，试试其他关键词或分类。</div>
                </BlurFade>
              ) : compact ? (
                <BlurFade delay={0.06}>
                  <div
                    className="rp-compact-list"
                    role="listbox"
                    aria-label="素材列表"
                    aria-multiselectable="true"
                  >
                    {visibleEntries.map((entry) => {
                      const cat = categoryOf(entry.path)
                      const selected = selection.selectedPaths.includes(entry.path)
                      return (
                        <div
                          className={cn('rp-compact-row', selected && 'selected')}
                          key={entry.path}
                          role="option"
                          aria-selected={selected}
                          tabIndex={0}
                          onClick={(event) => selection.selectItem(entry.path, event)}
                          onContextMenu={(event) => selection.openContextMenu(entry.path, event)}
                          onDoubleClick={() => navigate(fileHref(entry.path))}
                          onKeyDown={(event) => {
                            if (event.target !== event.currentTarget) return
                            if (event.key === 'Enter') navigate(fileHref(entry.path))
                            else if (event.key === ' ') {
                              event.preventDefault()
                              selection.selectItem(entry.path)
                            }
                          }}
                        >
                          <span className="rp-compact-icon">
                            <AssetGlyph path={entry.path} size={18} />
                          </span>
                          <span className="rp-compact-main">
                            <b>{baseName(entry.path)}</b>
                            <span>/{entry.path}</span>
                          </span>
                          <Badge variant="outline">{CATEGORY_META[cat].label}</Badge>
                          {lockedPaths.has(entry.path) && <Lock size={12} />}
                          <span className="rp-compact-size">{formatBytes(entry.size)}</span>
                          <Link to={fileHref(entry.path)} className="rp-card-link">
                            打开
                          </Link>
                        </div>
                      )
                    })}
                  </div>
                </BlurFade>
              ) : (
                <div
                  className="rp-card-grid"
                  role="listbox"
                  aria-label="素材卡片"
                  aria-multiselectable="true"
                >
                  {visibleEntries.map((entry, index) => {
                    const cat = categoryOf(entry.path)
                    const locked = lockedPaths.has(entry.path)
                    const selected = selection.selectedPaths.includes(entry.path)
                    return (
                      <BlurFade key={entry.path} delay={Math.min(index * 0.025, 0.2)}>
                        <article
                          className={cn('rp-card', selected && 'selected')}
                          role="option"
                          aria-selected={selected}
                          tabIndex={0}
                          onClick={(event) => selection.selectItem(entry.path, event)}
                          onContextMenu={(event) => selection.openContextMenu(entry.path, event)}
                          onDoubleClick={() => navigate(fileHref(entry.path))}
                          onKeyDown={(event) => {
                            if (event.target !== event.currentTarget) return
                            if (event.key === 'Enter') navigate(fileHref(entry.path))
                            else if (event.key === ' ') {
                              event.preventDefault()
                              selection.selectItem(entry.path)
                            }
                          }}
                        >
                          <div className="rp-card-media">
                            <span className="rp-card-glyph">
                              <AssetGlyph path={entry.path} size={48} />
                            </span>
                            {previewKind(entry.path) === 'image' && (
                              <img
                                src={objectUrl(org, repo, entry.sha256)}
                                alt=""
                                loading="lazy"
                                onError={(event) => {
                                  event.currentTarget.style.display = 'none'
                                }}
                              />
                            )}
                          </div>
                          <div className="rp-card-body">
                            <div className="rp-card-title">{baseName(entry.path)}</div>
                            <div className="rp-card-by">/{entry.path}</div>
                            <p className="rp-card-desc">
                              {dirOf(entry.path) ? `位于 /${dirOf(entry.path)}` : '位于根目录'}的
                              {CATEGORY_META[cat].label}素材，大小 {formatBytes(entry.size)}。
                            </p>
                            <div className="rp-card-tags">
                              <Badge variant="outline">{CATEGORY_META[cat].label}</Badge>
                              {locked && (
                                <Badge variant="outline">
                                  <Lock size={10} /> 锁定
                                </Badge>
                              )}
                              <span className="rp-card-rev">r{latest}</span>
                            </div>
                            <div className="rp-card-actions">
                              <Button asChild size="sm" className="rp-card-btn">
                                <Link to={fileHref(entry.path)}>打开</Link>
                              </Button>
                              <Link className="rp-card-link" to={workspaceHref}>
                                进入仓库资源
                              </Link>
                            </div>
                          </div>
                        </article>
                      </BlurFade>
                    )
                  })}
                </div>
              )}

              {filteredEntries.length > visibleEntries.length && (
                <BlurFade delay={0.08}>
                  <div className="rp-more-hint">
                    仅显示前 {visibleEntries.length} 个素材，进入仓库资源查看全部{' '}
                    {filteredEntries.length} 个。
                  </div>
                </BlurFade>
              )}
            </div>
          )}

          {tab === 'overview' && (
            <div className="rp-tabpanel" key="overview">
              <BlurFade delay={0.03}>
                <div className="ov-stats">
                  <MagicCard
                    className="ov-stat ov-stat-magic"
                    gradientSize={220}
                    gradientColor="rgba(56, 113, 225, 0.10)"
                    gradientFrom="#3871e1"
                    gradientTo="#8b5cf6"
                    gradientOpacity={0.85}
                  >
                    <span className="ov-stat-label">
                      <GitBranch size={12} /> 最新修订
                    </span>
                    <span className="ov-stat-value">
                      {latest > 0 ? (
                        <>
                          r<NumberTicker value={latest} className="ov-stat-tick" />
                        </>
                      ) : (
                        '—'
                      )}
                    </span>
                    <span className="ov-stat-hint">
                      {latestCommit ? latestCommit.message : '尚无提交'}
                    </span>
                  </MagicCard>
                  <MagicCard
                    className="ov-stat ov-stat-magic"
                    gradientSize={220}
                    gradientColor="rgba(56, 113, 225, 0.10)"
                    gradientFrom="#3871e1"
                    gradientTo="#8b5cf6"
                    gradientOpacity={0.85}
                  >
                    <span className="ov-stat-label">
                      <Boxes size={12} /> 素材总数
                    </span>
                    <span className="ov-stat-value">
                      <NumberTicker value={entries.length} className="ov-stat-tick" />
                    </span>
                    <span className="ov-stat-hint">
                      {formatBytes(totalBytes)} · {pathPackages} 个路径包
                    </span>
                  </MagicCard>
                  <MagicCard
                    className="ov-stat ov-stat-magic"
                    gradientSize={220}
                    gradientColor="rgba(56, 113, 225, 0.10)"
                    gradientFrom="#3871e1"
                    gradientTo="#8b5cf6"
                    gradientOpacity={0.85}
                  >
                    <span className="ov-stat-label">
                      <Inbox size={12} /> 待审批
                    </span>
                    <span className="ov-stat-value">
                      <NumberTicker value={pendingCount} className="ov-stat-tick" />
                    </span>
                    <span className="ov-stat-hint">共 {submissions.length} 个审批单</span>
                  </MagicCard>
                  <MagicCard
                    className="ov-stat ov-stat-magic"
                    gradientSize={220}
                    gradientColor="rgba(56, 113, 225, 0.10)"
                    gradientFrom="#3871e1"
                    gradientTo="#8b5cf6"
                    gradientOpacity={0.85}
                  >
                    <span className="ov-stat-label">
                      <Lock size={12} /> 文件锁
                    </span>
                    <span className="ov-stat-value">
                      <NumberTicker value={locks.length} className="ov-stat-tick" />
                    </span>
                    <span className="ov-stat-hint">当前有效锁</span>
                  </MagicCard>
                </div>
              </BlurFade>

              <div className="ov-grid">
                <BlurFade delay={0.07}>
                  <section className="ov-panel" id="composition">
                    <div className="ov-panel-head">
                      <h2>素材组成</h2>
                      <span>{entries.length > 0 ? `${entries.length} 个素材` : '暂无素材'}</span>
                    </div>
                    {entries.length === 0 ? (
                      <div className="ov-empty">
                        尚无素材。进入仓库资源后可上传文件创建首个提交。
                      </div>
                    ) : (
                      <>
                        <div className="ov-cat-list">
                          {CATEGORY_KEYS.filter((key) => categoryCounts[key] > 0).map((key) => {
                            const count = categoryCounts[key]
                            const percent = Math.round((count / entries.length) * 100)
                            return (
                              <div className="ov-cat-row" key={key}>
                                <span
                                  className="ov-cat-dot"
                                  style={{ background: CATEGORY_META[key].color }}
                                  aria-hidden="true"
                                />
                                <span className="ov-cat-name">{CATEGORY_META[key].label}</span>
                                <span className="ov-cat-bar">
                                  <span
                                    className="ov-cat-fill"
                                    style={{
                                      width: `${percent}%`,
                                      background: CATEGORY_META[key].color,
                                    }}
                                  />
                                </span>
                                <span className="ov-cat-count">{count}</span>
                              </div>
                            )
                          })}
                        </div>
                        <div className="ov-meta-line">
                          <span>目录 / 路径包</span>
                          <b>{pathPackages} 个</b>
                        </div>
                      </>
                    )}
                  </section>
                </BlurFade>

                <BlurFade delay={0.1}>
                  <section className="ov-panel" id="revisions">
                    <div className="ov-panel-head">
                      <h2>最近修订</h2>
                      <span>main 线性主线</span>
                    </div>
                    {revisions.length === 0 ? (
                      <div className="ov-empty">还没有修订记录。</div>
                    ) : (
                      <ol className="ov-revs">
                        {revisions.slice(0, 4).map((revision) => (
                          <li key={revision.id}>
                            <span className="ov-rev-no">r{revision.number}</span>
                            <div>
                              <div className="ov-rev-msg">{revision.message}</div>
                              <div className="ov-rev-meta">
                                {memberNames.get(revision.authorId) ??
                                  revision.authorId.slice(0, 8)}{' '}
                                · {formatTime(revision.createdAt)}
                              </div>
                            </div>
                          </li>
                        ))}
                      </ol>
                    )}
                  </section>
                </BlurFade>
              </div>

              <BlurFade delay={0.12}>
                <section className="ov-panel ov-panel-work">
                  <BorderBeam size={120} duration={12} colorFrom="#3871e1" colorTo="#8b5cf6" />
                  <div>
                    <h2>仓库资源</h2>
                    <p>浏览目录与分类素材、查看版本历史与审批队列，并上传新资源。</p>
                  </div>
                  <Button asChild size="sm">
                    <Link to={workspaceHref}>
                      进入仓库资源 <ArrowRight size={14} />
                    </Link>
                  </Button>
                </section>
              </BlurFade>
            </div>
          )}

          {tab === 'releases' && (
            <RepoReleases
              key={org + '/' + repo}
              org={org}
              repo={repo}
              role={orgData.role}
              latest={latest}
              revisions={revisions}
            />
          )}

          {tab === 'revisions' && (
            <div className="rp-tabpanel" key="revisions">
              <BlurFade delay={0.03}>
                <section className="ov-panel rp-revisions-panel">
                  <div className="ov-panel-head">
                    <h2>修订记录</h2>
                    <span>main 线性主线 · 共 {revisions.length} 个修订</span>
                  </div>
                  {revisions.length === 0 ? (
                    <div className="ov-empty">还没有修订记录。</div>
                  ) : (
                    <ol className="ov-revs rp-revs-full">
                      {revisions.slice(0, 30).map((revision) => (
                        <li key={revision.id}>
                          <span className="ov-rev-no">r{revision.number}</span>
                          <div>
                            <div className="ov-rev-msg">{revision.message}</div>
                            <div className="ov-rev-meta">
                              {memberNames.get(revision.authorId) ?? revision.authorId.slice(0, 8)}{' '}
                              · {formatTime(revision.createdAt)}
                            </div>
                          </div>
                          {revision.number === latest && (
                            <Badge variant="outline" className="rp-rev-latest">
                              最新
                            </Badge>
                          )}
                        </li>
                      ))}
                    </ol>
                  )}
                  <div className="rp-revisions-actions">
                    <Button asChild size="sm" variant="outline">
                      <Link to={`${workspaceHref}?view=git`}>在版本控制中查看</Link>
                    </Button>
                  </div>
                </section>
              </BlurFade>
            </div>
          )}
        </div>
      </div>

      <AssetContextMenu
        open={!!selection.contextMenu}
        x={selection.contextMenu?.x ?? 0}
        y={selection.contextMenu?.y ?? 0}
        org={org}
        repo={repo}
        entries={selectedEntries}
        primaryEntry={contextPrimaryEntry}
        mode="overview"
        onOpen={() => {
          if (contextPrimaryEntry) navigate(fileHref(contextPrimaryEntry.path))
        }}
        onLock={() => setLocksOpen(true)}
        onSelectAll={selection.selectAll}
        onClearSelection={selection.clearSelection}
        onClose={selection.closeContextMenu}
      />
      <LocksDialog
        open={locksOpen}
        onOpenChange={setLocksOpen}
        org={org}
        repo={repo}
        selectedPath={contextPrimaryEntry?.path ?? null}
        canWrite={canWrite}
        canForce={canForceLock}
        currentUserId={meQuery.data?.user.id}
        memberNames={memberNames}
      />
      <RepoUploadDialog
        open={uploadOpen}
        onOpenChange={setUploadOpen}
        org={org}
        repo={repo}
        onCreated={selection.clearSelection}
      />
    </main>
  )
}
