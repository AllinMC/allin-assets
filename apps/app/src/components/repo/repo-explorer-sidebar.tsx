import { useQuery } from '@tanstack/react-query'
import { Archive, FileUp, FolderOpen, LayoutGrid, Plus, Upload } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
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

/** 仓库工作台左侧统一侧栏：快捷操作 + 目录树 / 分类（复用外壳的唯一侧栏/抽屉） */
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
  const stagingState = useStagingState()
  const fileInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const zipInput = useRef<HTMLInputElement>(null)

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

  async function addQuickFiles(fileList: FileList | null, input: HTMLInputElement) {
    if (!fileList || fileList.length === 0) return
    const { added, failed } = await importBrowserFiles(Array.from(fileList))
    if (failed.length > 0) toast.error(`ZIP 解压失败：${failed.join('、')}`)
    if (added > 0) {
      toast.success(`已加入暂存区：${added} 个素材`)
      updateParams({ upload: 1 })
    }
    input.value = ''
  }

  return (
    <div className="ds-side-scroll ws-ds-nav">
      {allowUploads && (
        <div className="ws-quick-actions" aria-label="快捷操作">
          <div className="ws-quick-head">
            <span>快捷操作</span>
            <span className="ws-quick-meta">{stagingState.batches.length} 个暂存区</span>
          </div>
          <button
            type="button"
            className="ws-quick-open"
            onClick={() => updateParams({ upload: 1 })}
          >
            <Archive size={13} />
            <span>打开暂存区</span>
            <span className="ws-quick-badge">{stagingState.batches.length}</span>
          </button>
          <div className="ws-quick-grid">
            <button
              type="button"
              className="ws-quick-btn"
              onClick={() => {
                staging.createBatch()
                updateParams({ upload: 1 })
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
