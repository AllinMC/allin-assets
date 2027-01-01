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
  selectTextures,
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
  const [revision, setRevision] = useState(latest)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const snapshot = useQuery({
    queryKey: ['tree', org, repo, revision],
    queryFn: () => api.tree(org, repo, revision),
    enabled: revision > 0 && revision <= latest,
  })
  const { files, reason } = useMemo(() => {
    try {
      return { files: snapshot.data ? selectTextures(snapshot.data.entries) : [], reason: '' }
    } catch (e) {
      return { files: [], reason: (e as Error).message }
    }
  }, [snapshot.data])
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
      await api.publish(org, repo, { version, revision })
      done()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <DialogContent
      className="min-w-0 max-h-[90dvh] overflow-y-auto sm:max-w-xl"
      showCloseButton={!busy}
      onEscapeKeyDown={(e) => {
        if (busy) e.preventDefault()
      }}
      onPointerDownOutside={(e) => {
        if (busy) e.preventDefault()
      }}
    >
      <DialogHeader>
        <DialogTitle>发行贴图包</DialogTitle>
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
        <div className="min-w-0 rounded-md border p-3 text-sm">
          <div className="mb-2 flex items-center gap-2">
            <Package size={16} />
            Minecraft 贴图 · {files.length} 个文件 ·{' '}
            {formatBytes(files.reduce((sum, file) => sum + file.size, 0))}
          </div>
          <p className="text-xs text-muted-foreground">
            仅收录 assets 下各命名空间 textures 目录中的 PNG 和配套 .png.mcmeta。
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
            <ul className="mt-2 max-h-60 overflow-auto">
              {files.map((f) => (
                <li key={f.path} className="break-all py-0.5 font-mono text-xs" title={f.path}>
                  {f.path}
                </li>
              ))}
            </ul>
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
  const images =
    source.data?.entries.filter((f) => /^assets\/[^/]+\/textures\/.+\.png$/.test(f.path)) ?? []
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
              : '请先上传贴图并通过审批，合并后即可发行。'}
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
              {images.slice(0, 10).map((f) => (
                <Link
                  key={f.path}
                  to={
                    '/' +
                    org +
                    '/' +
                    repo +
                    '/assets?rev=' +
                    current.revision +
                    '&dir=' +
                    encodeURIComponent(f.path.slice(0, f.path.lastIndexOf('/'))) +
                    '&file=' +
                    encodeURIComponent(f.path)
                  }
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
