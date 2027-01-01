import { BundleRules, emptyRule, readRules, type DraftRule } from './bundle-rules'
import { BuildTokens } from './build-tokens'
import { GradleGuide } from './gradle-guide'
import { copyText as copy } from '../secret-actions'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Code2, Copy, Download, KeyRound, Package, Plus, Tag } from 'lucide-react'
import { toast } from 'sonner'
import {
  api,
  objectUrl,
  type Revision,
  type Role,
  type ReleaseInfo,
  releaseVersionSchema,
  planRelease,
  releaseLockText,
} from '@allin-assets/api-client'
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  Input,
  Label,
} from '@allin-assets/ui'
import { formatBytes, formatTime } from '@/lib/format'
import { can } from '@/lib/permissions'

type RepoProps = { org: string; repo: string }
type Props = RepoProps & { role: Role; latest: number; revisions: Revision[] }

function ReleaseForm({
  org,
  repo,
  latest,
  revisions,
  done,
  items,
}: Pick<Props, 'org' | 'repo' | 'latest' | 'revisions'> & {
  done: () => void
  items: ReleaseInfo[]
}) {
  const [version, setVersion] = useState(() => {
    const last = items[0]?.version
    if (!last) return '1.0.0'
    const prefix = last.slice(0, last.lastIndexOf('.') + 1)
    let next = BigInt(last.slice(prefix.length)) + 1n
    const published = new Set(items.map((r) => r.version))
    while (published.has(prefix + next)) next++
    return (prefix + next).length <= 48 ? prefix + next : ''
  })
  const versionError = !releaseVersionSchema.safeParse(version).success
    ? '请使用三段式版本号，例如 1.0.0'
    : items.some((r) => r.version === version)
      ? '此版本已发行，请更换版本号'
      : ''
  const [custom, setCustom] = useState(!!items[0]?.rules)
  const [rows, setRows] = useState<DraftRule[]>(
    () =>
      items[0]?.rules?.map((r) => ({
        ...r,
        include: r.include.join(', '),
        exclude: r.exclude.join(', '),
      })) ?? [{ ...emptyRule }],
  )
  const [search, setSearch] = useState('')
  const rules = useMemo(() => (custom ? readRules(rows) : undefined), [custom, rows])
  const [revision, setRevision] = useState(latest)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const snapshot = useQuery({
    queryKey: ['tree', org, repo, revision],
    queryFn: () => api.tree(org, repo, revision),
    enabled: revision > 0 && revision <= latest,
  })
  const folders = useMemo(() => {
    const paths = new Set<string>()
    for (const f of snapshot.data?.entries ?? []) {
      for (let i = f.path.indexOf('/'); i !== -1; i = f.path.indexOf('/', i + 1))
        paths.add(f.path.slice(0, i))
    }
    return [...paths].sort()
  }, [snapshot.data])
  const { files, reason } = useMemo(() => {
    try {
      return { files: snapshot.data ? planRelease(snapshot.data.entries, rules) : [], reason: '' }
    } catch (e) {
      return { files: [], reason: (e as Error).message }
    }
  }, [snapshot.data, rules])
  const filtered = search
    ? files.filter((f) => f.path.includes(search) || f.source.includes(search))
    : files
  const skipped = (snapshot.data?.entries.length ?? 0) - new Set(files.map((f) => f.source)).size
  const blocked =
    busy ||
    !Number.isInteger(revision) ||
    revision < 1 ||
    revision > latest ||
    !files.length ||
    !!versionError ||
    snapshot.isError
  async function publish() {
    if (blocked) return
    setBusy(true)
    setError('')
    try {
      await api.publish(org, repo, { version, revision, rules })
      done()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <DialogContent
      className="min-w-0 max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
      showCloseButton={!busy}
      onEscapeKeyDown={(e) => {
        if (busy) e.preventDefault()
      }}
      onPointerDownOutside={(e) => {
        if (busy) e.preventDefault()
      }}
    >
      <DialogHeader>
        <DialogTitle>发行资源包</DialogTitle>
        <DialogDescription>
          选定已合并的修订。发行后版本号和内容将固定，更新请使用新版本。
        </DialogDescription>
      </DialogHeader>
      <form
        className="grid min-w-0 gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void publish()
        }}
      >
        <div className="flex flex-wrap gap-2" role="group" aria-label="打包方式">
          {[false, true].map((value) => (
            <Button
              type="button"
              key={String(value)}
              variant={custom === value ? 'default' : 'outline'}
              size="sm"
              aria-pressed={custom === value}
              disabled={busy}
              onClick={() => {
                setCustom(value)
                setError('')
                setSearch('')
              }}
            >
              {value ? '自定义资源' : 'Minecraft 贴图'}
            </Button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="release-version">版本号</Label>
            <Input
              id="release-version"
              placeholder="1.0.0"
              value={version}
              onChange={(e) => {
                setVersion(e.target.value)
                setError('')
              }}
              disabled={busy}
              required
              maxLength={48}
            />
          </div>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="release-revision">来源修订</Label>
            <Input
              type="number"
              list="release-revisions"
              id="release-revision"
              value={revision || ''}
              disabled={busy}
              required
              min={1}
              max={latest}
              onChange={(e) => {
                setRevision(Number(e.target.value))
                setError('')
              }}
            />
            <datalist id="release-revisions">
              {revisions.map((r) => (
                <option key={r.id} value={r.number}>
                  {r.message}
                </option>
              ))}
            </datalist>
          </div>
        </div>
        {versionError && (
          <p role="alert" className="text-xs text-destructive">
            {versionError}
          </p>
        )}
        {custom && (
          <BundleRules
            rows={rows}
            setRows={(next) => {
              setRows(next)
              setError('')
            }}
            busy={busy}
            folders={folders}
          />
        )}
        <div className="min-w-0 rounded-md border p-3 text-sm" aria-label="发行预览">
          <div className="mb-2 flex items-center gap-2">
            <Package size={16} />
            {custom ? '打包预览' : 'Minecraft 贴图'} · {files.length} 个文件 ·{' '}
            {formatBytes(files.reduce((sum, file) => sum + file.size, 0))}
          </div>
          <p className="text-xs text-muted-foreground">
            {custom
              ? '未收录 ' + skipped + ' 个文件。请核对下列目标路径，勿包含密钥或未授权原稿。'
              : '仅收录 assets 下各命名空间 textures 目录中的 PNG 和配套 .png.mcmeta。模型、音频和其他文件请选择自定义资源。'}
          </p>
          {snapshot.isLoading ? (
            <p>正在核对修订…</p>
          ) : reason ? (
            <p className="mt-2 break-all text-destructive" role="alert">
              {reason}
            </p>
          ) : snapshot.isError ? (
            <p role="alert">无法读取修订</p>
          ) : (
            <>
              {files.length > 12 && (
                <Input
                  className="mt-2"
                  aria-label="查找打包文件"
                  placeholder="查找源文件或包内路径…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              )}
              <ul className="mt-2 max-h-32 overflow-auto" key={search}>
                {filtered.slice(0, 100).map((f) => (
                  <li key={f.path} className="break-all py-1 font-mono text-xs" title={f.source}>
                    {f.path}
                    {f.source !== f.path && (
                      <div className="text-muted-foreground">← {f.source}</div>
                    )}
                  </li>
                ))}
              </ul>
              {filtered.length > 100 && (
                <p className="text-xs text-muted-foreground">
                  显示前 100 项，共匹配 {filtered.length} 项
                </p>
              )}
              {!filtered.length && <p>没有匹配的文件</p>}
            </>
          )}
        </div>
        {error && (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        )}
        <Button disabled={blocked} type="submit">
          {busy ? '正在发行…' : '确认发行'}
        </Button>
      </form>
    </DialogContent>
  )
}

export function RepoReleases({ org, repo, role, latest, revisions }: Props) {
  const client = useQueryClient()
  const [publishing, setPublishing] = useState(false)
  const [panel, setPanel] = useState<'keys' | 'gradle' | null>(null)
  const [version, selectVersion] = useState('')
  const admin = can(role, 'org.settings')
  const key = ['releases', org, repo]
  const query = useQuery({ queryKey: key, queryFn: () => api.releases(org, repo) })
  const items = query.data?.items ?? []
  const current = items.find((item) => item.version === version) ?? items[0]
  const source = useQuery({
    queryKey: ['tree', org, repo, current?.revision],
    queryFn: () => api.tree(org, repo, current!.revision),
    enabled: !!current,
  })
  const preview = useMemo(() => {
    if (!source.data || !current) return []
    try {
      return planRelease(source.data.entries, current.rules)
    } catch {
      return []
    }
  }, [source.data, current])
  const images = preview.filter((f) => /\.(png|jpe?g|webp)$/i.test(f.path))
  const types = new Map<string, number>()
  for (const file of preview) {
    const ext = file.path.split('/').pop()?.split('.').pop()?.toLowerCase() ?? ''
    types.set(ext, (types.get(ext) ?? 0) + 1)
  }
  function openSource(path: string) {
    const dir = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
    return (
      '/' +
      org +
      '/' +
      repo +
      '/assets?' +
      new URLSearchParams({ rev: String(current?.revision), dir, file: path })
    )
  }
  function done() {
    selectVersion('')
    setPublishing(false)
    void client.invalidateQueries({ queryKey: key })
    void client.invalidateQueries({ queryKey: ['org', org] })
    toast.success('发行成功')
  }
  return (
    <section className="rp-tabpanel gap-4" aria-label="资源发行">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">发行版本</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            从已合并的修订生成固定版本，供客户端构建下载。
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {admin && (
            <Button size="sm" variant="outline" onClick={() => setPanel('keys')}>
              <KeyRound />
              构建密钥
            </Button>
          )}
          {can(role, 'submission.review') && (
            <Button size="sm" disabled={!latest} onClick={() => setPublishing(true)}>
              <Plus />
              新建发行
            </Button>
          )}
        </div>
      </div>
      {query.isLoading ? (
        <p>正在读取发行版本…</p>
      ) : query.isError ? (
        <p role="alert">
          无法读取发行记录{' '}
          <Button variant="outline" size="sm" onClick={() => void query.refetch()}>
            重试
          </Button>
        </p>
      ) : !current ? (
        <div className="ov-panel p-8 text-center text-sm text-muted-foreground">
          <p>
            {latest
              ? '尚未发行任何版本，请从已合并的修订新建发行。'
              : '请先上传资源并通过审批，合并后即可发行。'}
          </p>
          <Link
            className="mt-3 inline-block text-[var(--ide-link)]"
            to={'/' + org + '/' + repo + '/assets' + (latest ? '?view=git' : '')}
          >
            {latest ? '检查修订记录' : '进入工作台'}
          </Link>
        </div>
      ) : (
        <>
          <div className="ov-panel overflow-hidden">
            <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
              <Tag size={17} className="text-[var(--ide-link)]" />
              <strong className="text-base">{current.version}</strong>
              <span className="flex items-center gap-1 text-xs text-[var(--ide-success)]">
                <CheckCircle2 size={14} />
                {current === items[0] ? '最近发行' : '历史版本'}
              </span>
              <span className="ml-auto text-xs text-muted-foreground">
                <Link
                  className="text-[var(--ide-link)]"
                  to={'/' + org + '/' + repo + '/assets?rev=' + current.revision}
                >
                  修订 r{current.revision}
                </Link>{' '}
                · {formatTime(current.createdAt)} · {current.files} 个文件 ·{' '}
                {formatBytes(current.size)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 p-4">
              {source.isError && (
                <p role="alert">
                  无法载入缩略图{' '}
                  <Button size="sm" variant="outline" onClick={() => void source.refetch()}>
                    重试
                  </Button>
                </p>
              )}
              {current.rules && (
                <div className="grid w-full min-w-0 gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <strong>自定义资源 · {current.rules.length} 条规则</strong>
                    {[...types]
                      .sort((a, b) => b[1] - a[1])
                      .slice(0, 10)
                      .map(([type, count]) => (
                        <span key={type} className="rounded bg-muted px-2 py-1">
                          {type.toUpperCase()} · {count}
                        </span>
                      ))}
                  </div>
                  <details className="min-w-0 text-xs">
                    <summary className="cursor-pointer text-[var(--ide-link)]">
                      查看打包规则
                    </summary>
                    <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-all">
                      {JSON.stringify(current.rules, null, 2)}
                    </pre>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void copy(JSON.stringify(current.rules, null, 2))}
                    >
                      复制规则 JSON
                    </Button>
                  </details>
                  {!images.length && (
                    <div className="grid gap-1">
                      {preview.slice(0, 4).map((f) => (
                        <Link
                          key={f.path}
                          to={openSource(f.source)}
                          className="truncate font-mono text-xs text-[var(--ide-link)]"
                        >
                          {f.path}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {images.slice(0, 10).map((f) => (
                <Link
                  key={f.path}
                  to={openSource(f.source)}
                  title={f.path}
                  className="grid h-16 w-16 place-items-center rounded-md border bg-[var(--ide-win)] hover:border-[var(--ide-link)]"
                >
                  <img
                    alt={f.path.split('/').pop()}
                    className="h-14 w-14 object-contain [image-rendering:pixelated]"
                    src={objectUrl(org, repo, f.sha256)}
                  />
                </Link>
              ))}
              {images.length > 10 && <span className="text-sm">+{images.length - 10}</span>}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
              <div className="min-w-0">
                <span className="text-xs text-muted-foreground">Maven 坐标</span>
                <p className="mt-1 font-mono text-xs break-all">
                  {current.group}:{current.artifact}:{current.version}@zip
                </p>
                <p className="mt-2 font-mono text-xs break-all text-muted-foreground">
                  SHA-256 {current.sha256}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void copy(releaseLockText(current))}
                >
                  <Copy />
                  复制版本锁
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void copy(location.origin + current.downloadPath)}
                >
                  <Copy />
                  复制下载链接
                </Button>
                <Button asChild size="sm" variant="outline">
                  <a href={current.downloadPath} download>
                    <Download />
                    下载 ZIP
                  </a>
                </Button>
                <Button size="sm" onClick={() => setPanel('gradle')}>
                  <Code2 />
                  接入 Gradle
                </Button>
              </div>
            </div>
          </div>
          {items.length > 1 && (
            <>
              <h3 className="text-sm font-semibold">全部版本 · {items.length}</h3>
              <ol className="ov-panel divide-y">
                {items.map((r) => (
                  <li key={r.version} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 basis-64 grow">
                      <div className="flex flex-wrap items-center gap-3 text-sm">
                        <button
                          className="cursor-pointer font-semibold text-[var(--ide-link)] hover:underline"
                          aria-pressed={current === r}
                          onClick={() => selectVersion(r.version)}
                        >
                          {r.version}
                        </button>
                        {current === r && (
                          <span className="text-xs text-muted-foreground">正在查看</span>
                        )}
                        <Link
                          className="text-[var(--ide-link)]"
                          to={'/' + org + '/' + repo + '/assets?rev=' + r.revision}
                        >
                          修订 r{r.revision}
                        </Link>
                        <span className="text-xs text-muted-foreground">
                          {formatTime(r.createdAt)} · {formatBytes(r.size)}
                        </span>
                      </div>
                      <p className="mt-1 font-mono text-xs break-all text-muted-foreground">
                        SHA-256 {r.sha256}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={current === r}
                        variant="outline"
                        aria-label={'查看版本 ' + r.version}
                        onClick={() => selectVersion(r.version)}
                      >
                        查看
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void copy(releaseLockText(r))}
                      >
                        复制锁文件
                      </Button>
                      <Button asChild size="sm">
                        <a href={r.downloadPath} download>
                          <Download />
                          下载 ZIP
                        </a>
                      </Button>
                    </div>
                  </li>
                ))}
              </ol>
            </>
          )}
        </>
      )}
      <Dialog open={publishing} onOpenChange={setPublishing}>
        {publishing && <ReleaseForm {...{ org, repo, latest, revisions, done, items }} />}
      </Dialog>
      <Dialog
        open={panel !== null}
        onOpenChange={(open) => {
          if (!open) setPanel(null)
        }}
      >
        {panel === 'keys' && <BuildTokens {...{ org, repo }} />}
        {panel === 'gradle' && current && (
          <GradleGuide release={current} manage={admin ? () => setPanel('keys') : undefined} />
        )}
      </Dialog>
    </section>
  )
}
