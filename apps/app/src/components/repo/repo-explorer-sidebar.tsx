import { useQuery } from '@tanstack/react-query'
import {
  Archive,
  FileUp,
  FolderOpen,
  GitBranch,
  LayoutGrid,
  Monitor,
  Plus,
  Star,
  Upload,
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { api, type DiffEntry, type TreeEntry } from '@allin-assets/api-client'
import { cn } from '@allin-assets/ui'
import { CATEGORY_KEYS, CATEGORY_META, categoryOf, parseCategory } from '@/lib/repo-explorer'
import { can } from '@/lib/permissions'
import { staging, useStagingState } from '@/lib/staging'
import { importBrowserFiles } from '@/lib/staging-files'
import { WorkspaceTree } from '@/components/repo/workspace-tree'

const EMPTY_ENTRIES: TreeEntry[] = []
const EMPTY_DIFF: DiffEntry[] = []

type FavoriteKind = 'dir' | 'category' | 'staging' | 'versions'
type CategoryValue = 'all' | (typeof CATEGORY_KEYS)[number]

interface RepoFavorite {
  id: string
  kind: FavoriteKind
  value: string
  label: string
}

const DEFAULT_FAVORITES: RepoFavorite[] = [
  { id: 'staging:staging', kind: 'staging', value: 'staging', label: '暂存区' },
  { id: 'versions:versions', kind: 'versions', value: 'versions', label: '版本管理' },
]

function favoriteId(kind: FavoriteKind, value: string): string {
  return `${kind}:${value}`
}

function favoriteIcon(kind: FavoriteKind): ReactNode {
  if (kind === 'dir') return <FolderOpen size={14} className="win-ic folder" />
  if (kind === 'category') return <LayoutGrid size={14} className="win-ic" />
  if (kind === 'staging') return <Archive size={14} className="ws-fold-ic" />
  return <GitBranch size={14} className="win-ic model" />
}

function SidebarNavRow({
  icon,
  label,
  meta,
  active,
  favorite,
  onOpen,
  onToggleFavorite,
  title,
}: {
  icon: ReactNode
  label: string
  meta?: ReactNode
  active?: boolean
  favorite?: boolean
  onOpen: () => void
  onToggleFavorite?: () => void
  title?: string
}) {
  return (
    <div className="ws-nav-line">
      <button
        type="button"
        className={cn('win-nav-item ws-nav-item-main', active && 'sel')}
        onClick={onOpen}
        title={title ?? label}
      >
        {icon}
        <span className="win-nav-label">{label}</span>
        {meta !== undefined && <span className="win-nav-meta">{meta}</span>}
      </button>
      {onToggleFavorite && (
        <button
          type="button"
          className={cn('ws-nav-star', favorite && 'on')}
          aria-label={favorite ? `取消收藏 ${label}` : `收藏 ${label}`}
          aria-pressed={!!favorite}
          title={favorite ? '取消收藏' : '收藏到快速访问'}
          onClick={(event) => {
            event.stopPropagation()
            onToggleFavorite()
          }}
        >
          <Star size={12} fill={favorite ? 'currentColor' : 'none'} />
        </button>
      )}
    </div>
  )
}

/**
 * 仓库资源管理器侧栏（Windows 资源管理器风格）：
 * 暂存快捷操作 + 快速访问收藏 + 此电脑导航（全部素材 / 暂存区 / 版本管理）+ 分类 + 可收藏目录树。
 */
export function RepoExplorerSidebar({ org, repo }: { org: string; repo: string }) {
  const [searchParams, setSearchParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const fileParam = searchParams.get('file')
  const dirParam =
    searchParams.get('dir') ||
    (fileParam
      ? fileParam.includes('/')
        ? fileParam.slice(0, fileParam.lastIndexOf('/'))
        : ''
      : '')
  const catParam = parseCategory(searchParams.get('cat'))
  const revParamRaw = searchParams.get('rev')
  const revParam = revParamRaw ? Number(revParamRaw) : undefined
  const commitParamRaw = searchParams.get('commit')
  const commitParam = commitParamRaw ? Number(commitParamRaw) : undefined
  const viewParam = searchParams.get('view')
  const isStagingPage = location.pathname.endsWith('/staging')
  const isWorkspacePage = location.pathname.endsWith('/assets')
  const browseActive = isWorkspacePage && viewParam !== 'git'
  const versionsActive = isWorkspacePage && viewParam === 'git'

  const stagingState = useStagingState()
  const fileInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const zipInput = useRef<HTMLInputElement>(null)
  const favoritesKey = `allin:repo-favorites:${org}/${repo}`
  const [favorites, setFavorites] = useState<RepoFavorite[]>(DEFAULT_FAVORITES)

  // 每个仓库单独保存收藏夹（localStorage）
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(favoritesKey)
      if (raw === null) {
        setFavorites(DEFAULT_FAVORITES)
        return
      }
      const parsed = JSON.parse(raw) as unknown
      if (!Array.isArray(parsed)) {
        setFavorites(DEFAULT_FAVORITES)
        return
      }
      const valid = parsed.filter(
        (item): item is RepoFavorite =>
          !!item &&
          typeof item === 'object' &&
          typeof (item as RepoFavorite).id === 'string' &&
          typeof (item as RepoFavorite).kind === 'string' &&
          typeof (item as RepoFavorite).value === 'string' &&
          typeof (item as RepoFavorite).label === 'string',
      )
      setFavorites(valid)
    } catch {
      setFavorites(DEFAULT_FAVORITES)
    }
  }, [favoritesKey])

  // 每个仓库拥有独立暂存区
  useEffect(() => {
    staging.setScope(`${org}/${repo}`)
  }, [org, repo])

  const orgQuery = useQuery({
    queryKey: ['org', org],
    queryFn: () => api.org(org),
    enabled: !!org,
  })
  const repoQuery = useQuery({
    queryKey: ['repo', org, repo],
    queryFn: () => api.repo(org, repo),
    enabled: !!org && !!repo,
  })
  const latest = repoQuery.data?.repo.latestRevision ?? 0
  const revCandidate = revParam ?? commitParam
  const viewRev = revCandidate && revCandidate > 0 && revCandidate <= latest ? revCandidate : latest
  const historical = viewRev !== latest
  const canWrite = !!orgQuery.data && can(orgQuery.data.role, 'repo.write')
  const allowUploads = canWrite && !historical
  const repoName = repoQuery.data?.repo.name ?? repo

  const treeQuery = useQuery({
    queryKey: ['tree', org, repo, viewRev],
    queryFn: () => api.tree(org, repo, viewRev),
    enabled: !!org && !!repo && viewRev > 0,
  })
  const diffFrom = Math.max(viewRev - 1, 0)
  const diffQuery = useQuery({
    queryKey: ['diff', org, repo, diffFrom, viewRev],
    queryFn: () => api.diff(org, repo, diffFrom, viewRev),
    enabled: !!org && !!repo && viewRev > 0,
  })
  const locksQuery = useQuery({
    queryKey: ['locks', org, repo],
    queryFn: () => api.locks(org, repo),
    enabled: !!org && !!repo,
  })

  const entries = treeQuery.data?.entries ?? EMPTY_ENTRIES
  const diffEntries = diffQuery.data?.entries ?? EMPTY_DIFF
  const locks = locksQuery.data?.items ?? []
  const statusByPath = useMemo(
    () => new Map(diffEntries.map((entry) => [entry.path, entry.action])),
    [diffEntries],
  )
  const lockedPaths = useMemo(() => new Set(locks.map((lock) => lock.path)), [locks])
  const categoryCounts = useMemo(() => {
    const counts: Record<CategoryValue, number> = {
      all: entries.length,
      model: 0,
      image: 0,
      audio: 0,
      text: 0,
      other: 0,
    }
    for (const entry of entries) counts[categoryOf(entry.path)] += 1
    return counts
  }, [entries])

  const favoriteSet = useMemo(() => new Set(favorites.map((item) => item.id)), [favorites])
  const favoriteDirPaths = useMemo(
    () => new Set(favorites.filter((item) => item.kind === 'dir').map((item) => item.value)),
    [favorites],
  )
  const stagedCount = stagingState.batches.reduce((sum, batch) => sum + batch.rows.length, 0)

  const updateParams = (patch: Record<string, string | number | null | undefined>) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === undefined || value === '') next.delete(key)
      else next.set(key, String(value))
    }
    setSearchParams(next)
  }

  /** 在工作台内切换保留历史修订等上下文；从暂存目录跳回工作台则重新构造查询参数 */
  const openWorkspace = (patch: Record<string, string | number | null | undefined>) => {
    if (isWorkspacePage) {
      updateParams(patch)
      return
    }
    const next = new URLSearchParams()
    for (const [key, value] of Object.entries(patch)) {
      if (value !== null && value !== undefined && value !== '') next.set(key, String(value))
    }
    const query = next.toString()
    navigate(`/${org}/${repo}/assets${query ? `?${query}` : ''}`)
  }

  const openStaging = () => {
    if (!isStagingPage) navigate(`/${org}/${repo}/staging`)
  }

  const openAll = () => openWorkspace({ cat: null, dir: null, file: null, view: null })
  const openCategory = (cat: CategoryValue) =>
    openWorkspace({ cat, dir: null, file: null, view: null })
  const openVersions = () => openWorkspace({ view: 'git', dir: null, cat: null, file: null })

  const toggleFavorite = (input: { kind: FavoriteKind; value: string; label: string }) => {
    const id = favoriteId(input.kind, input.value)
    const next = favoriteSet.has(id)
      ? favorites.filter((item) => item.id !== id)
      : [...favorites, { ...input, id }]
    setFavorites(next)
    try {
      window.localStorage.setItem(favoritesKey, JSON.stringify(next))
    } catch {
      // localStorage 不可用时仍保留当前会话内收藏
    }
  }

  const favoriteActive = (item: RepoFavorite): boolean => {
    if (item.kind === 'dir') {
      return browseActive && !catParam && dirParam === item.value
    }
    if (item.kind === 'category') return browseActive && catParam === item.value
    if (item.kind === 'staging') return isStagingPage
    return versionsActive
  }

  const openFavorite = (item: RepoFavorite) => {
    if (item.kind === 'dir') {
      openWorkspace({ cat: null, dir: item.value || null, file: null, view: null })
    } else if (item.kind === 'category') {
      openCategory(item.value as CategoryValue)
    } else if (item.kind === 'staging') {
      openStaging()
    } else {
      openVersions()
    }
  }

  async function addQuickFiles(fileList: FileList | null, input: HTMLInputElement) {
    if (!fileList || fileList.length === 0) return
    const { added, failed } = await importBrowserFiles(Array.from(fileList))
    input.value = ''
    if (failed.length > 0) toast.error(`ZIP 解压失败：${failed.join('、')}`)
    if (added > 0) {
      toast.success(`已加入暂存区：${added} 个素材`)
      openStaging()
    }
  }

  const allActive = browseActive && !catParam && !dirParam

  return (
    <div className="ds-side-scroll ws-ds-nav">
      {allowUploads && (
        <div className="ws-quick-actions" aria-label="快捷操作">
          <div className="ws-quick-head">
            <span>暂存快捷操作</span>
            <span className="ws-quick-meta">{stagingState.batches.length} 个暂存区</span>
          </div>
          <button type="button" className="ws-quick-open" onClick={openStaging}>
            <Archive size={13} />
            <span>打开暂存目录</span>
            <span className="ws-quick-badge">{stagedCount}</span>
          </button>
          <div className="ws-quick-grid">
            <button
              type="button"
              className="ws-quick-btn"
              onClick={() => {
                staging.createBatch()
                openStaging()
              }}
            >
              <Plus size={13} /> 新建暂存区
            </button>
            <button
              type="button"
              className="ws-quick-btn"
              onClick={() => fileInput.current?.click()}
            >
              <FileUp size={13} /> 多选文件
            </button>
            <button
              type="button"
              className="ws-quick-btn"
              onClick={() => folderInput.current?.click()}
            >
              <FolderOpen size={13} /> 整文件夹
            </button>
            <button
              type="button"
              className="ws-quick-btn"
              title="上传 ZIP 并自动解压到暂存区"
              onClick={() => zipInput.current?.click()}
            >
              <Upload size={13} /> 上传 ZIP
            </button>
          </div>
          <input
            ref={fileInput}
            type="file"
            multiple
            className="hidden"
            onChange={(event) => {
              if (event.target) void addQuickFiles(event.target.files, event.target)
            }}
          />
          <input
            ref={folderInput}
            type="file"
            multiple
            className="hidden"
            onChange={(event) => {
              if (event.target) void addQuickFiles(event.target.files, event.target)
            }}
            {...{ webkitdirectory: '', directory: '' }}
          />
          <input
            ref={zipInput}
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            onChange={(event) => {
              if (event.target) void addQuickFiles(event.target.files, event.target)
            }}
          />
        </div>
      )}

      <nav className="win-nav ws-sidebar-nav" aria-label="资源管理器导航">
        <section className="win-nav-group" aria-label="快速访问收藏">
          <div className="win-nav-heading">
            <Star size={12} /> 快速访问 · 收藏
          </div>
          {favorites.length === 0 ? (
            <div className="ws-fav-empty">点击导航或目录右侧的 ☆ 固定到这里</div>
          ) : (
            favorites.map((item) => (
              <SidebarNavRow
                key={item.id}
                icon={favoriteIcon(item.kind)}
                label={item.label}
                title={item.kind === 'dir' ? `/${item.value}` : item.label}
                active={favoriteActive(item)}
                favorite
                onOpen={() => openFavorite(item)}
                onToggleFavorite={() =>
                  toggleFavorite({ kind: item.kind, value: item.value, label: item.label })
                }
              />
            ))
          )}
        </section>

        <section className="win-nav-group" aria-label="此电脑仓库导航">
          <div className="win-nav-heading">
            <Monitor size={12} />
            <span>此电脑</span>
            <span className="win-nav-heading-meta" title={repoName}>
              {repoName}
            </span>
          </div>
          <SidebarNavRow
            icon={<FolderOpen size={14} className="win-ic folder" />}
            label="全部素材"
            meta={entries.length}
            active={allActive}
            favorite={favoriteSet.has(favoriteId('dir', ''))}
            onOpen={openAll}
            onToggleFavorite={() => toggleFavorite({ kind: 'dir', value: '', label: '全部素材' })}
          />
          <SidebarNavRow
            icon={<Archive size={14} className="ws-fold-ic" />}
            label="暂存区"
            meta={`${stagedCount} 项`}
            active={isStagingPage}
            favorite={favoriteSet.has(favoriteId('staging', 'staging'))}
            onOpen={openStaging}
            onToggleFavorite={() =>
              toggleFavorite({ kind: 'staging', value: 'staging', label: '暂存区' })
            }
          />
          <SidebarNavRow
            icon={<GitBranch size={14} className="win-ic model" />}
            label="版本管理"
            meta={`r${latest}`}
            active={versionsActive}
            favorite={favoriteSet.has(favoriteId('versions', 'versions'))}
            onOpen={openVersions}
            onToggleFavorite={() =>
              toggleFavorite({ kind: 'versions', value: 'versions', label: '版本管理' })
            }
          />
        </section>

        <section className="win-nav-group" aria-label="素材分类">
          <div className="win-nav-heading">
            <LayoutGrid size={12} /> 分类
          </div>
          <SidebarNavRow
            icon={<LayoutGrid size={14} className="win-ic" />}
            label="全部分类"
            meta={categoryCounts.all}
            active={browseActive && catParam === 'all'}
            favorite={favoriteSet.has(favoriteId('category', 'all'))}
            onOpen={() => openCategory('all')}
            onToggleFavorite={() =>
              toggleFavorite({ kind: 'category', value: 'all', label: '全部分类' })
            }
          />
          {CATEGORY_KEYS.filter((key) => categoryCounts[key] > 0).map((key) => (
            <SidebarNavRow
              key={key}
              icon={
                <span
                  className="ws-cat-dot"
                  style={{ background: CATEGORY_META[key].color }}
                  aria-hidden="true"
                />
              }
              label={CATEGORY_META[key].label}
              meta={categoryCounts[key]}
              active={browseActive && catParam === key}
              favorite={favoriteSet.has(favoriteId('category', key))}
              onOpen={() => openCategory(key)}
              onToggleFavorite={() =>
                toggleFavorite({ kind: 'category', value: key, label: CATEGORY_META[key].label })
              }
            />
          ))}
        </section>

        <section className="win-nav-group" aria-label="目录树">
          <div className="win-nav-heading">
            <FolderOpen size={12} /> 目录
          </div>
          <WorkspaceTree
            entries={entries}
            selectedDir={browseActive && !catParam ? dirParam : null}
            statusByPath={statusByPath}
            lockedPaths={lockedPaths}
            favoritePaths={favoriteDirPaths}
            onSelectDir={(path) =>
              openWorkspace({ cat: null, dir: path || null, file: null, view: null })
            }
            onToggleFavorite={(path, label) =>
              toggleFavorite({ kind: 'dir', value: path, label: path ? label : '全部素材' })
            }
          />
          <div className="ws-nav-hint">
            悬停目录或导航项点击 ☆ 可固定到快速访问；收藏按仓库保存在本地。
          </div>
        </section>
      </nav>
    </div>
  )
}
