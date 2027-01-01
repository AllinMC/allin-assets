import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, Copy, Download, KeyRound, Package, Plus, Tag } from 'lucide-react'
import { toast } from 'sonner'
import { api, objectUrl, type Revision, type Role, releaseLockText } from '@allin-assets/api-client'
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

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast.success('已复制')
  } catch {
    toast.error('复制失败，请手动选择文字')
  }
}

function BuildTokens({ org, repo }: RepoProps) {
  const client = useQueryClient()
  const [name, setName] = useState('')
  const [days, setDays] = useState(30)
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const key = ['build-tokens', org, repo]
  const tokens = useQuery({ queryKey: key, queryFn: () => api.buildTokens(org, repo) })
  async function issue() {
    setBusy(true)
    try {
      const issued = await api.issueBuildToken(org, repo, { name, days })
      setSecret(issued.token)
      setName('')
      await client.invalidateQueries({ queryKey: key })
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function revoke(id: string, label: string) {
    if (!window.confirm('撤销「' + label + '」？使用它的新下载将会失败。')) return
    setBusy(true)
    try {
      await api.revokeBuildToken(org, repo, id)
      setSecret('')
      await client.invalidateQueries({ queryKey: key })
      toast.success('令牌已撤销')
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <DialogContent className="min-w-0 max-h-[90dvh] overflow-y-auto sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>构建令牌</DialogTitle>
        <DialogDescription>
          仅允许下载本仓库的发行包。请将令牌存入构建环境的密钥管理服务。
        </DialogDescription>
      </DialogHeader>
      {secret ? (
        <div className="grid min-w-0 gap-2">
          <Label htmlFor="new-secret">仅显示一次，关闭后无法找回</Label>
          <Input id="new-secret" readOnly value={secret} onFocus={(e) => e.target.select()} />
          <Button onClick={() => void copy(secret)}>复制令牌</Button>
        </div>
      ) : (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void issue()
          }}
        >
          <div className="grid min-w-0 flex-1 gap-2">
            <Label htmlFor="token-name">名称</Label>
            <Input
              required
              id="token-name"
              maxLength={64}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="例如 Forge CI"
            />
          </div>
          <div className="grid w-24 gap-2">
            <Label htmlFor="token-days">有效天数</Label>
            <Input
              required
              type="number"
              id="token-days"
              value={days || ''}
              min={1}
              max={90}
              onChange={(e) => setDays(Number(e.target.value))}
            />
          </div>
          <Button disabled={!name.trim() || busy}>创建</Button>
        </form>
      )}
      {tokens.isError && <p role="alert">无法读取令牌列表</p>}
      <div className="max-h-60 overflow-auto">
        {tokens.data?.items.map((t) => (
          <div className="flex items-center justify-between gap-2 border-t py-3" key={t.id}>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{t.name}</p>
              <p className="text-xs text-muted-foreground">
                {new Date(t.expiresAt).getTime() <= Date.now() ? '已过期' : '到期时间'} ·{' '}
                {formatTime(t.expiresAt)}
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void revoke(t.id, t.name)}
            >
              撤销
            </Button>
          </div>
        ))}
      </div>
    </DialogContent>
  )
}

function ReleaseForm({
  org,
  repo,
  latest,
  revisions,
  done,
}: Pick<Props, 'org' | 'repo' | 'latest' | 'revisions'> & { done: () => void }) {
  const [version, setVersion] = useState('')
  const [revision, setRevision] = useState(latest)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const snapshot = useQuery({
    queryKey: ['tree', org, repo, revision],
    queryFn: () => api.tree(org, repo, revision),
    enabled: revision > 0 && revision <= latest,
  })
  const files =
    snapshot.data?.entries.filter((f) => /^assets\/[^/]+\/textures\//.test(f.path)) ?? []
  async function publish() {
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
    <DialogContent className="min-w-0 max-h-[90dvh] overflow-y-auto sm:max-w-xl">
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
              onChange={(e) => setVersion(e.target.value)}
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
              required
              min={1}
              max={latest}
              onChange={(e) => setRevision(Number(e.target.value))}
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
        <div className="min-w-0 rounded-md border p-3 text-sm">
          <div className="mb-2 flex items-center gap-2">
            <Package size={16} />
            Minecraft 贴图 · {files.length} 个文件
          </div>
          <p className="text-xs text-muted-foreground">
            仅收录 assets 下各命名空间 textures 目录中的 PNG 和配套 .png.mcmeta。
          </p>
          {snapshot.isError ? (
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
        <Button
          disabled={busy || !files.length || !version.trim() || snapshot.isError}
          type="submit"
        >
          {busy ? '正在发行…' : '确认发行'}
        </Button>
      </form>
    </DialogContent>
  )
}

export function RepoReleases({ org, repo, role, latest, revisions }: Props) {
  const client = useQueryClient()
  const [publishing, setPublishing] = useState(false)
  const [managing, setManaging] = useState(false)
  const key = ['releases', org, repo]
  const query = useQuery({ queryKey: key, queryFn: () => api.releases(org, repo) })
  const items = query.data?.items ?? []
  const current = items[0]
  const source = useQuery({
    queryKey: ['tree', org, repo, current?.revision],
    queryFn: () => api.tree(org, repo, current!.revision),
    enabled: !!current,
  })
  const images =
    source.data?.entries.filter((f) => /^assets\/[^/]+\/textures\/.+\.png$/.test(f.path)) ?? []
  function done() {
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
          {can(role, 'org.settings') && (
            <Button size="sm" variant="outline" onClick={() => setManaging(true)}>
              <KeyRound />
              构建令牌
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
        <p role="alert">无法读取发行记录</p>
      ) : !current ? (
        <div className="ov-panel p-8 text-center text-sm text-muted-foreground">
          {latest ? '尚未发行任何版本' : '请先上传贴图并通过审批，合并后即可发行。'}
        </div>
      ) : (
        <>
          <div className="ov-panel overflow-hidden">
            <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
              <Tag size={17} className="text-[var(--ide-link)]" />
              <strong className="text-base">{current.version}</strong>
              <span className="flex items-center gap-1 text-xs text-[var(--ide-success)]">
                <CheckCircle2 size={14} />
                最近发行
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
                <Button asChild size="sm">
                  <a href={current.downloadPath} download>
                    <Download />
                    下载 ZIP
                  </a>
                </Button>
              </div>
            </div>
          </div>
          {items.length > 1 && (
            <>
              <h3 className="text-sm font-semibold">历史发行</h3>
              <ol className="ov-panel divide-y">
                {items.slice(1).map((r) => (
                  <li key={r.version} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-3 text-sm">
                        <strong>{r.version}</strong>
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
                    <div className="flex gap-2">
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
        {publishing && <ReleaseForm {...{ org, repo, latest, revisions, done }} />}
      </Dialog>
      <Dialog open={managing} onOpenChange={setManaging}>
        {managing && <BuildTokens {...{ org, repo }} />}
      </Dialog>
    </section>
  )
}
