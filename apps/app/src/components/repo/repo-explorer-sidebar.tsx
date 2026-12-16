import { useQuery } from '@tanstack/react-query'
import { FolderOpen, LayoutGrid } from 'lucide-react'
import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, type DiffEntry, type TreeEntry } from '@allin-assets/api-client'
import { cn } from '@allin-assets/ui'
import { CATEGORY_KEYS, CATEGORY_META, categoryOf, parseCategory } from '@/lib/repo-explorer'
import { WorkspaceTree } from '@/components/repo/workspace-tree'

const EMPTY_ENTRIES: TreeEntry[] = []
const EMPTY_DIFF: DiffEntry[] = []

/** 仓库工作台左侧统一侧栏：目录树 / 分类（复用外壳的唯一侧栏/抽屉） */
export function RepoExplorerSidebar({ org, repo }: { org: string; repo: string }) {
  const [searchParams, setSearchParams] = useSearchParams()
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

  const repoQuery = useQuery({
    queryKey: ['repo', org, repo],
    queryFn: () => api.repo(org, repo),
    enabled: !!org && !!repo,
  })
  const latest = repoQuery.data?.repo.latestRevision ?? 0
  const revCandidate = revParam ?? commitParam
  const viewRev = revCandidate && revCandidate > 0 && revCandidate <= latest ? revCandidate : latest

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
    const counts: Record<'all' | (typeof CATEGORY_KEYS)[number], number> = {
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

  const updateParams = (patch: Record<string, string | number | null | undefined>) => {
    const next = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value === null || value === undefined || value === '') next.delete(key)
      else next.set(key, String(value))
    }
    setSearchParams(next)
  }

  const chooseTab = (tab: 'dir' | 'category') => {
    if (tab === 'category') updateParams({ cat: 'all', dir: null, file: null })
    else updateParams({ cat: null, file: null })
  }

  const selectCategory = (cat: 'all' | (typeof CATEGORY_KEYS)[number]) => {
    updateParams({ cat, dir: null, file: null })
  }

  const selectDir = (path: string) => {
    updateParams({ cat: null, dir: path || null, file: null })
  }

  return (
    <div className="ds-side-scroll ws-ds-nav">
      <div className="ws-nav-tabs">
        <button
          type="button"
          className={cn('ws-nav-tab', !catParam && 'on')}
          onClick={() => chooseTab('dir')}
        >
          <FolderOpen size={13} /> 目录
        </button>
        <button
          type="button"
          className={cn('ws-nav-tab', !!catParam && 'on')}
          onClick={() => chooseTab('category')}
        >
          <LayoutGrid size={13} /> 分类
        </button>
      </div>
      {catParam ? (
        <div className="ws-cat-list">
          <button
            type="button"
            className={cn('win-nav-item', catParam === 'all' && 'sel')}
            onClick={() => selectCategory('all')}
          >
            <LayoutGrid size={14} className="win-ic" />
            <span className="win-nav-label">全部素材</span>
            <span className="win-nav-meta">{categoryCounts.all}</span>
          </button>
          {CATEGORY_KEYS.filter((key) => categoryCounts[key] > 0).map((key) => (
            <button
              key={key}
              type="button"
              className={cn('win-nav-item', catParam === key && 'sel')}
              onClick={() => selectCategory(key)}
            >
              <span
                className="ws-cat-dot"
                style={{ background: CATEGORY_META[key].color }}
                aria-hidden="true"
              />
              <span className="win-nav-label">{CATEGORY_META[key].label}</span>
              <span className="win-nav-meta">{categoryCounts[key]}</span>
            </button>
          ))}
          <div className="ws-nav-hint">分类视图跨目录汇总全部素材，适合整体盘点与检索。</div>
        </div>
      ) : (
        <>
          <WorkspaceTree
            entries={entries}
            selectedDir={dirParam}
            statusByPath={statusByPath}
            lockedPaths={lockedPaths}
            onSelectDir={selectDir}
          />
          <div className="ws-nav-hint">目录即路径包：选中目录即可查看该路径下的全部素材。</div>
        </>
      )}
    </div>
  )
}
