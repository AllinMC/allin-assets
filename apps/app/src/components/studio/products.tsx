import { useEffect, useState, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useSearchParams, useParams } from 'react-router-dom'
import {
  Archive,
  ArrowRight,
  Boxes,
  ChevronDown,
  CloudCheck,
  Copy,
  Download,
  FileArchive,
  FolderOpen,
  GitBranch,
  History,
  Layers3,
  Package,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import {
  api,
  request,
  type Product,
  type ProductSpec,
  type ProductPreview,
  type ProductVersion,
  type Repo,
  type Role,
} from '@allin-assets/api-client'
import { can } from '@/lib/permissions'
import { formatBytes, formatTime } from '@/lib/format'
import { toast } from 'sonner'
import './products.css'

type Rule = ProductSpec['rules'][number]
const root = (org: string) => '/orgs/' + org + '/products'
function workspace(org: string, repo: string, path = '', file?: string, revision?: number) {
  const q = new URLSearchParams()
  if (path) q.set('dir', path)
  if (file) {
    q.set('file', file)
    q.set('open', revision ? 'preview' : 'edit')
  }
  if (revision) q.set('rev', String(revision))
  return '/' + org + '/' + repo + '/assets?' + q
}
const humanError = (e: unknown) => (e instanceof Error ? e.message : '请求失败，请重试')
const ruleFor = (repo: Repo, from = ''): Rule => ({
  repo: repo.slug,
  revision: repo.latestRevision,
  from,
  to: from,
  include: ['**/*'],
  exclude: [],
})
function DownloadLink({ org, version }: { org: string; version: ProductVersion }) {
  return (
    <a
      className="dp-btn primary"
      href={
        '/api/v1' +
        root(org) +
        '/' +
        version.spec.slug +
        '/versions/' +
        version.version +
        '/download'
      }
      download
    >
      <Download />
      下载 ZIP
    </a>
  )
}
export function MyDrafts({ org, repos }: { org: string; repos: Repo[] }) {
  const drafts = useQuery({
    queryKey: ['my-drafts', org],
    queryFn: () =>
      request<{
        items: {
          repoId: string
          count: number
          updatedAt: string
          resume?: { id: string; name: string }
        }[]
      }>('/orgs/' + org + '/drafts'),
    refetchOnMount: 'always',
    staleTime: 0,
  })
  const refresh = drafts.refetch
  useEffect(() => {
    const update = () => {
      void refresh()
    }
    window.addEventListener('draft-synced', update)
    return () => window.removeEventListener('draft-synced', update)
  }, [refresh])
  return (
    <section className="dp dp-shelf">
      <div className="dp-title">
        <h2>
          <CloudCheck />
          我的暂存
        </h2>
        <small>仅自己可见 · 同账号跨端同步</small>
      </div>
      {drafts.isError ? (
        <button className="dp-btn" onClick={() => void drafts.refetch()}>
          加载失败，重试
        </button>
      ) : drafts.isLoading ? (
        <p>正在查询账号草稿…</p>
      ) : drafts.data?.items.length ? (
        [...drafts.data.items]
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .map((d) => {
            const repo = repos.find((r) => r.id === d.repoId)
            if (!repo) return null
            const path = '/' + org + '/' + repo.slug + '/staging'
            return (
              <div key={d.repoId} className="dp-item">
                <Link to={path}>
                  <Archive />
                  {repo.name} · {d.count} 项
                </Link>
                <small>{formatTime(d.updatedAt)}</small>
                {d.resume && (
                  <Link
                    className="dp-btn"
                    title={d.resume.name}
                    to={path + '?resume=' + encodeURIComponent(d.resume.id)}
                  >
                    继续编辑 {d.resume.name}
                    <ArrowRight />
                  </Link>
                )}
              </div>
            )
          })
      ) : (
        <p>还没有待提交的文件。打开模型开始编辑，或从素材仓库上传文件。</p>
      )}
    </section>
  )
}
function Preview({
  org,
  spec,
  summary = false,
  onReady,
}: {
  org: string
  spec: ProductSpec
  summary?: boolean
  onReady?: (ok: boolean) => void
}) {
  const [term, setTerm] = useState('')
  const [limit, more] = useState(12)
  const [filter, choose] = useState(-1)
  useEffect(() => {
    if (filter >= spec.rules.length) choose(-1)
  }, [filter, spec.rules.length])
  const [submitted, submit] = useState(spec)
  useEffect(() => {
    const id = setTimeout(() => submit(spec), 300)
    return () => clearTimeout(id)
  }, [spec])
  const available = Boolean(
    submitted.name.trim() && /^[a-z0-9][a-z0-9-]{1,31}$/.test(submitted.slug),
  )
  const result = useQuery({
    queryKey: ['product-preview', org, submitted],
    queryFn: () =>
      request<ProductPreview>(root(org) + '/preview', { method: 'POST', body: submitted }),
    enabled: available,
    retry: false,
    staleTime: 30000,
  })
  const data = available && submitted === spec ? result.data : undefined
  useEffect(() => onReady?.(!!data), [data, onReady])
  const matches = useMemo(
    () =>
      data?.entries.filter(
        (f) =>
          (filter === -1 || f.rule === filter) &&
          (f.path + ' ' + f.source).toLowerCase().includes(term.toLowerCase()),
      ) ?? [],
    [data, term, filter],
  )
  if (!available) return <p>请填名称和 2–32 位英文标识，支持小写字母、数字和连字符。</p>
  if (result.error && submitted === spec)
    return (
      <p className="dp-error" role="alert">
        {humanError(result.error)}
      </p>
    )
  if (!data) return <p role="status">正在校验目录与文件冲突…</p>
  return (
    <div className="dp-preview">
      <div className="dp-row">
        <strong>
          {data.files.toLocaleString()} 个文件 · {formatBytes(data.size)}
        </strong>
        <small>{spec.packFormat ? '另生成 pack.mcmeta' : '附文件校验清单'}</small>
      </div>
      {!summary && (
        <>
          <div className="dp-search">
            <Search />
            <input
              aria-label="查找成品文件"
              value={term}
              placeholder="搜索文件名、来源或包内路径"
              onChange={(e) => {
                setTerm(e.target.value)
                more(12)
              }}
            />
            <select
              aria-label="按来源筛选"
              value={filter}
              onChange={(e) => {
                choose(Number(e.target.value))
                more(12)
              }}
            >
              <option value={-1}>全部来源</option>
              {spec.rules.map((r, i) => (
                <option key={i} value={i}>
                  {r.repo} / {r.from || '根目录'} · {data.counts[i]}
                </option>
              ))}
            </select>
          </div>
          {matches.slice(0, limit).map((f) => {
            const r = spec.rules[f.rule]!
            const dir = f.source.split('/').slice(0, -1).join('/')
            return (
              <div className="dp-file" key={f.path}>
                <div>
                  <b>{f.path}</b>
                  <small>
                    {r.repo} · r{r.revision} / {f.source}
                  </small>
                </div>
                <small>{formatBytes(f.size)}</small>
                <Link
                  title="只读查看打包时的文件"
                  to={workspace(org, r.repo, dir, f.source, r.revision)}
                >
                  查看原件
                </Link>
                <Link to={workspace(org, r.repo, dir, f.source)}>
                  {/\.bbmodel$/i.test(f.source) ? '编辑模型' : '打开主线'}
                </Link>
              </div>
            )
          })}
          {!matches.length && <p>没有匹配的文件</p>}
          {matches.length > limit && (
            <button className="dp-btn" onClick={() => more(limit + 50)}>
              显示更多 · 共 {matches.length} 项
            </button>
          )}
        </>
      )}
    </div>
  )
}
function SourceRule({
  org,
  rule,
  repos,
  i,
  change,
  remove,
}: {
  org: string
  rule: Rule
  repos: Repo[]
  i: number
  change: (v: Rule) => void
  remove?: () => void
}) {
  const tree = useQuery({
    queryKey: ['product-tree', org, rule.repo, rule.revision],
    queryFn: () => api.tree(org, rule.repo, rule.revision),
    enabled: !!rule.revision,
    staleTime: Infinity,
  })
  const revisions = useQuery({
    queryKey: ['commits', org, rule.repo, 100],
    queryFn: () => api.commits(org, rule.repo, 100),
  })
  const dirs = useMemo(() => {
    const items = new Map<string, number>()
    for (const entry of tree.data?.entries ?? []) {
      for (let j = entry.path.indexOf('/'); j > 0; j = entry.path.indexOf('/', j + 1)) {
        const dir = entry.path.slice(0, j)
        items.set(dir, (items.get(dir) ?? 0) + 1)
      }
    }
    return [...items].sort(([a], [b]) => a.localeCompare(b))
  }, [tree.data])
  const n = i + 1
  const latest = repos.find((r) => r.slug === rule.repo)?.latestRevision
  return (
    <section className="dp-rule">
      <div className="dp-rule-grid">
        <label>
          素材仓库
          <select
            aria-label={'素材仓库 ' + n}
            value={rule.repo}
            onChange={(e) => change(ruleFor(repos.find((r) => r.slug === e.target.value)!))}
          >
            {repos.map((r) => (
              <option key={r.id} value={r.slug} disabled={!r.latestRevision}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          修订
          <select
            aria-label={'修订 ' + n}
            value={rule.revision}
            onChange={(e) => change({ ...rule, revision: Number(e.target.value) })}
          >
            {[
              ...new Set([
                latest,
                ...(revisions.data?.items ?? []).map((r) => r.number),
                rule.revision,
              ]),
            ]
              .filter(Boolean)
              .map((v) => (
                <option key={v} value={v}>
                  r{v}
                  {latest === v ? ' 最新' : ''}
                </option>
              ))}
          </select>
        </label>
        <label>
          来源目录
          <select
            aria-label={'来源目录 ' + n}
            value={rule.from}
            onChange={(e) =>
              change({
                ...rule,
                from: e.target.value,
                to: rule.from === rule.to ? e.target.value : rule.to,
              })
            }
          >
            <option value="">全部目录</option>
            {rule.from && !dirs.some(([k]) => k === rule.from) && (
              <option value={rule.from}>{rule.from}</option>
            )}
            {dirs.map(([k, count]) => (
              <option key={k} value={k}>
                {k} · {count}
              </option>
            ))}
          </select>
        </label>
        <ArrowRight />
        <label>
          包内目录
          <input
            aria-label={'包内目录 ' + n}
            placeholder="留空放在根目录"
            value={rule.to}
            onChange={(e) => change({ ...rule, to: e.target.value })}
          />
        </label>
        <button
          className="dp-icon"
          aria-label={'移除来源 ' + n}
          disabled={!remove}
          onClick={remove}
        >
          <Trash2 />
        </button>
      </div>
      {tree.isError && <p className="dp-error">无法获取目录，请检查来源修订。</p>}
      <details>
        <summary>
          筛选文件 · {rule.include.join(', ') || '空'}
          {rule.exclude.length ? ' · 排除 ' + rule.exclude.join(', ') : ''}
        </summary>
        <div className="dp-filters">
          {(['include', 'exclude'] as const).map((k) => (
            <label key={k}>
              {k === 'include' ? '包含' : '排除'}（每行一项）
              <textarea
                aria-label={(k === 'include' ? '包含' : '排除') + ' ' + n}
                value={rule[k].join('\n')}
                onChange={(e) => change({ ...rule, [k]: e.target.value.split('\n') })}
              />
            </label>
          ))}
        </div>
        <small>** 匹配任意层级，* 匹配一段名称。例如 **/*.png 或 drafts/**</small>
      </details>
    </section>
  )
}
type EditorState = { spec: ProductSpec; revision: number }
function Composer({
  org,
  repos,
  initial,
  close,
  done,
}: {
  org: string
  repos: Repo[]
  initial: EditorState
  close: () => void
  done: () => Promise<void>
}) {
  const [spec, set] = useState(initial.spec)
  const [valid, validate] = useState(false)
  const [busy, wait] = useState(false)
  const [error, report] = useState('')
  const dirty = spec !== initial.spec
  useEffect(() => {
    if (!dirty) return
    const fn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', fn)
    return () => window.removeEventListener('beforeunload', fn)
  }, [dirty])
  const clean = useMemo(
    () => ({
      ...spec,
      rules: spec.rules.map((r) => ({
        ...r,
        from: r.from.trim(),
        to: r.to.trim(),
        include: r.include.map((x) => x.trim()).filter(Boolean),
        exclude: r.exclude.map((x) => x.trim()).filter(Boolean),
      })),
    }),
    [spec],
  )
  function update(patch: Partial<ProductSpec>) {
    set({ ...spec, ...patch })
    validate(false)
    report('')
  }
  async function save() {
    wait(true)
    try {
      await request(root(org), { method: 'PUT', body: { revision: initial.revision, spec: clean } })
      await done()
      toast.success('已保存编排，可以生成新版本')
    } catch (e) {
      report(humanError(e))
    } finally {
      wait(false)
    }
  }
  const available = repos.filter((r) => r.latestRevision)
  return (
    <div className="dp-card dp-editor" data-unsaved={dirty}>
      <div className="dp-title">
        <h2>
          <GitBranch />
          {initial.revision ? '编辑编排' : '新建成品'}
        </h2>
        <button
          className="dp-icon"
          aria-label="退出编排"
          onClick={() => {
            if (!dirty || confirm('放弃未保存的编排修改？')) close()
          }}
        >
          <X />
        </button>
      </div>
      <fieldset disabled={busy}>
        <div className="dp-fields">
          <label>
            成品名称
            <input
              value={spec.name}
              onChange={(e) => update({ name: e.target.value })}
              placeholder="例如 S1 完整资源包"
            />
          </label>
          <label>
            英文标识
            <input
              value={spec.slug}
              disabled={!!initial.revision}
              onChange={(e) => update({ slug: e.target.value })}
              placeholder="小写字母、数字、连字符"
            />
          </label>
          <label>
            交付格式
            <select
              value={spec.packFormat === null ? 'zip' : 'mc'}
              onChange={(e) => update({ packFormat: e.target.value === 'zip' ? null : 15 })}
            >
              <option value="zip">通用 ZIP</option>
              <option value="mc">Minecraft 资源包</option>
            </select>
          </label>
          {spec.packFormat !== null && (
            <label>
              pack_format
              <input
                type="number"
                min={1}
                value={spec.packFormat || ''}
                onChange={(e) => update({ packFormat: Number(e.target.value) })}
              />
            </label>
          )}
        </div>
        <div className="dp-title">
          <h3>目录映射</h3>
          <button
            className="dp-btn"
            disabled={spec.rules.length >= 64}
            onClick={() => update({ rules: [...spec.rules, ruleFor(available[0]!)] })}
          >
            <Plus />
            添加来源
          </button>
        </div>
        {spec.rules.map((rule, i) => (
          <SourceRule
            key={i}
            org={org}
            repos={repos}
            i={i}
            rule={rule}
            change={(r) => update({ rules: spec.rules.map((old, j) => (i === j ? r : old)) })}
            remove={
              spec.rules.length <= 1
                ? undefined
                : () => update({ rules: spec.rules.filter((_, j) => j !== i) })
            }
          />
        ))}
        <details className="dp-check">
          <summary>查看打包清单</summary>
          <Preview org={org} spec={clean} />
        </details>
        <div className="dp-row dp-save">
          <Preview org={org} spec={clean} summary onReady={validate} />
          <button className="dp-btn primary" disabled={!valid || busy} onClick={() => void save()}>
            {busy ? '保存中…' : '保存编排'}
          </button>
        </div>
        {error && (
          <p role="alert" className="dp-error">
            {error}
          </p>
        )}
      </fieldset>
    </div>
  )
}
type Pane = 'files' | 'history' | 'publish' | 'sources'
function Sources({ org, spec, repos }: { org: string; spec: ProductSpec; repos: Repo[] }) {
  return (
    <div className="dp-sources">
      {spec.rules.map((r, i) => {
        const repo = repos.find((a) => a.slug === r.repo)
        return (
          <div key={i}>
            <Link to={workspace(org, r.repo, r.from)}>
              <FolderOpen />
              {repo?.name ?? r.repo} · r{r.revision}
            </Link>
            <div>
              <code>{r.from || '全部目录'}</code>
              <ArrowRight />
              <code>{r.to || '包根目录'}</code>
            </div>
            <small>
              包含 {r.include.join(', ')}{' '}
              {r.exclude.length ? ' · 排除 ' + r.exclude.join(', ') : ''}
            </small>
          </div>
        )
      })}
    </div>
  )
}
function ProductCard({
  org,
  product,
  repos,
  write,
  edit,
  done,
}: {
  org: string
  product: Product
  repos: Repo[]
  write: boolean
  edit: (editor: EditorState) => void
  done: () => Promise<void>
}) {
  const [pane, show] = useState<Pane>()
  const [version, changeVersion] = useState('')
  const [error, report] = useState('')
  const [busy, wait] = useState(false)
  const { spec, versions } = product
  const latest = versions[0]
  const pending = !latest || JSON.stringify(spec) !== JSON.stringify(latest.spec)
  const selected = latest?.spec ?? spec
  const next = latest ? latest.version.replace(/\d+$/, (v) => String(Number(v) + 1)) : '1.0.0'
  const [params] = useSearchParams()
  const folder = params.get('folder')
  const { repo: currentRepo } = useParams()
  const addable = repos.find((r) => r.slug === currentRepo)
  const slugs = [...new Set(spec.rules.map((r) => r.repo))]
  const stale = spec.rules.some(
    (r) => r.revision !== (repos.find((a) => a.slug === r.repo)?.latestRevision ?? r.revision),
  )
  function toggle(p: Pane) {
    show(pane === p ? undefined : p)
    report('')
  }
  async function build() {
    wait(true)
    report('')
    try {
      await request(root(org) + '/' + spec.slug + '/versions', {
        method: 'POST',
        body: { version: version || next, revision: product.revision },
      })
      await done()
      toast.success('成品已归档，可直接下载')
      show('history')
      changeVersion('')
    } catch (e) {
      report(humanError(e))
    } finally {
      wait(false)
    }
  }
  return (
    <article className="dp-card" aria-label={spec.name}>
      <div className="dp-top">
        <span className="dp-mark">
          <Package />
        </span>
        <div className="dp-grow">
          <h3>{spec.name}</h3>
          <div className="dp-meta">
            {latest ? (
              <>
                <b>v{latest.version}</b>
                <span>{latest.files.toLocaleString()} 个文件</span>
                <span>{formatBytes(latest.size)}</span>
              </>
            ) : (
              <span>尚未归档</span>
            )}
            <span>
              {selected.packFormat ? 'Minecraft · 格式 ' + selected.packFormat : '通用 ZIP'}
            </span>
          </div>
        </div>
        {latest && <DownloadLink org={org} version={latest} />}
      </div>
      {pending && latest && <p className="dp-note">编排有更改，当前下载仍为 v{latest.version}。</p>}
      <div className="dp-actions">
        <button onClick={() => toggle('files')} aria-pressed={pane === 'files'}>
          <Search />
          查找文件
        </button>
        <button onClick={() => toggle('sources')} aria-pressed={pane === 'sources'}>
          <Layers3 />
          {slugs.length} 个来源仓库
          <ChevronDown />
        </button>
        <button onClick={() => toggle('history')} aria-pressed={pane === 'history'}>
          <History />
          历史版本
        </button>
        {write && (
          <>
            <span className="dp-grow" />
            {addable &&
              folder &&
              spec.rules.length < 64 &&
              !spec.rules.some((r) => r.repo === addable.slug && r.from === folder) && (
                <button
                  title={folder}
                  onClick={() =>
                    edit({
                      spec: { ...spec, rules: [...spec.rules, ruleFor(addable, folder)] },
                      revision: product.revision,
                    })
                  }
                >
                  <Plus />
                  加入当前目录
                </button>
              )}
            <button onClick={() => edit({ spec, revision: product.revision })}>
              <GitBranch />
              编辑编排
            </button>
            <button
              onClick={() =>
                edit({ spec: { ...spec, slug: '', name: spec.name + ' 副本' }, revision: 0 })
              }
            >
              <Copy />
              另存为
            </button>
            <button aria-pressed={pane === 'publish'} onClick={() => toggle('publish')}>
              <FileArchive />
              生成版本
            </button>
          </>
        )}
      </div>
      {pane === 'files' && (
        <div className="dp-detail">
          <h4>{latest ? '已归档 v' + latest.version : '编排预览'}</h4>
          <Preview org={org} spec={selected} />
        </div>
      )}
      {pane === 'sources' && (
        <div className="dp-detail">
          <h4>当前编排 · {spec.rules.length} 条映射</h4>
          <Sources org={org} spec={spec} repos={repos} />
        </div>
      )}
      {pane === 'history' && (
        <div className="dp-detail">
          {!versions.length && <p>还没有成品版本。</p>}
          {versions.map((v) => (
            <div key={v.version} className="dp-version">
              <div className="dp-row">
                <strong>v{v.version}</strong>
                <small>
                  {formatTime(v.createdAt)} · {formatBytes(v.size)}
                </small>
                <DownloadLink org={org} version={v} />
              </div>
              <details>
                <summary>归档目录与校验值</summary>
                <small>SHA-256 · {v.sha256}</small>
                <Sources org={org} spec={v.spec} repos={repos} />
              </details>
            </div>
          ))}
        </div>
      )}
      {pane === 'publish' && (
        <div className="dp-detail">
          <h4>用当前编排创建不可覆盖的 ZIP</h4>
          {stale && (
            <p className="dp-note">
              部分仓库有更新。将使用下列固定修订，若要使用新修订，请先编辑编排。
            </p>
          )}
          <Sources org={org} spec={spec} repos={repos} />
          <Preview org={org} spec={spec} summary />
          <div className="dp-row">
            <input
              aria-label="成品版本号"
              disabled={busy}
              value={version}
              placeholder={next}
              onChange={(e) => changeVersion(e.target.value)}
            />
            <button className="dp-btn primary" disabled={busy} onClick={() => void build()}>
              {busy ? '正在打包并校验…' : '确认归档 ' + (version || next)}
            </button>
          </div>
          {error && (
            <p className="dp-error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}
    </article>
  )
}
export function ProductHub({ org, role, repo }: { org: string; role: Role | null; repo?: string }) {
  const client = useQueryClient()
  const [params] = useSearchParams()
  const [editor, edit] = useState<EditorState>()
  const [query, search] = useState('')
  const available = useQuery({ queryKey: ['repos', org], queryFn: () => api.repos(org) })
  const list = useQuery({
    queryKey: ['products', org],
    queryFn: () => request<{ items: Product[] }>(root(org)),
    staleTime: 0,
  })
  const repos = available.data?.items ?? []
  const write = can(role, 'submission.review')
  const items = (list.data?.items ?? []).filter(
    (p) =>
      !repo ||
      p.spec.rules.some((r) => r.repo === repo) ||
      p.versions.some((v) => v.spec.rules.some((r) => r.repo === repo)),
  )
  const filtered = (repo && params.get('folder') ? (list.data?.items ?? []) : items).filter((p) =>
    (p.spec.name + ' ' + p.spec.slug).toLowerCase().includes(query.trim().toLowerCase()),
  )
  const source = repos.find((r) => (repo ? r.slug === repo : r.latestRevision > 0))
  const create = () => {
    if (source)
      edit({
        revision: 0,
        spec: {
          name: '',
          slug: '',
          packFormat: null,
          rules: [ruleFor(source, repo ? (params.get('folder') ?? '') : '')],
        },
      })
  }
  async function done() {
    await client.invalidateQueries({ queryKey: ['products', org] })
    await client.invalidateQueries({ queryKey: ['org', org] })
    search('')
    edit(undefined)
  }
  const begin = (e: EditorState) => {
    edit(e)
  }
  return (
    <section className="dp" aria-label="成品中心">
      {repo && params.get('folder') && (
        <p>当前目录 · {params.get('folder')} · 可添加到已有成品，或创建独立成品。</p>
      )}
      {editor ? (
        <Composer
          org={org}
          initial={editor}
          repos={repos}
          close={() => edit(undefined)}
          done={done}
        />
      ) : (
        <>
          <div className="dp-title">
            <h2>
              <Boxes />
              {repo ? '关联成品' : '我的资源包'}
            </h2>
            {!!repo && <Link to={'/' + org}>全部资源包</Link>}
            {write && !!source?.latestRevision && (
              <button className="dp-btn" onClick={create}>
                <Plus />
                {repo && params.get('folder') ? '用当前目录新建' : '新建成品'}
              </button>
            )}
          </div>
          {items.length > 1 && (
            <div className="dp-search">
              <Search />
              <input
                aria-label="搜索资源包"
                placeholder="按成品名称或标识搜索"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </div>
          )}
          {list.isError || available.isError ? (
            <button
              className="dp-btn"
              onClick={() => {
                void list.refetch()
                void available.refetch()
              }}
            >
              加载失败，重试
            </button>
          ) : list.isLoading || available.isLoading ? (
            <p>加载资源包…</p>
          ) : !items.length && !filtered.length ? (
            <div className="dp-empty">
              <Package />
              <h3>还没有关联的资源包</h3>
              <p>
                {!source?.latestRevision
                  ? '先上传素材并合并首个修订。'
                  : write
                    ? '选择一个或多个仓库的目录，预检后生成一份可下载的 ZIP。'
                    : '评审员创建成品后即可在这里下载。'}
              </p>
            </div>
          ) : !filtered.length ? (
            <p>没有匹配的成品。</p>
          ) : (
            filtered.map((product) => (
              <ProductCard
                key={product.spec.slug}
                product={product}
                org={org}
                repos={repos}
                write={write}
                edit={begin}
                done={done}
              />
            ))
          )}
        </>
      )}
    </section>
  )
}
