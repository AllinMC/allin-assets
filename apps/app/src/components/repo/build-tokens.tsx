import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, RefreshCw, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { api, type BuildTokenInfo } from '@allin-assets/api-client'
import {
  Button,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from '@allin-assets/ui'
import { SecretActions } from '../secret-actions'
import { formatTime } from '@/lib/format'

export function BuildTokens({ org, repo }: { org: string; repo: string }) {
  const client = useQueryClient()
  const [name, setName] = useState('')
  const [days, setDays] = useState('30')
  const [issued, setIssued] = useState<(BuildTokenInfo & { token: string }) | null>(null)
  const [revoking, setRevoking] = useState<BuildTokenInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const key = ['build-tokens', org, repo]
  const tokens = useQuery({
    queryKey: key,
    queryFn: () => api.buildTokens(org, repo),
    refetchInterval: 30000,
  })
  const items = tokens.data?.items ?? []
  const duplicate = items.some(
    (t) => t.name === name.trim() && Date.parse(t.expiresAt) > Date.now(),
  )
  async function submit() {
    if (busy) return
    setBusy(true)
    try {
      if (revoking) {
        await api.revokeBuildToken(org, repo, revoking.id)
        setRevoking(null)
        toast.success('已撤销构建密钥')
      } else {
        if (!name.trim() || duplicate || issued) return
        const created = await api.issueBuildToken(org, repo, {
          name: name.trim(),
          days: Number(days),
        })
        setIssued(created)
        setName('')
      }
      await client.invalidateQueries({ queryKey: key })
    } catch (e) {
      toast.error((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <DialogContent
      className="min-w-0 max-h-[90dvh] overflow-y-auto sm:max-w-xl"
      showCloseButton={!busy}
      onPointerDownOutside={(e) => {
        if (busy || issued) e.preventDefault()
      }}
      onEscapeKeyDown={(e) => {
        if (busy) e.preventDefault()
      }}
    >
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <KeyRound size={16} />
          构建密钥
        </DialogTitle>
        <DialogDescription className="break-all">
          {org}/{repo} · 仅可下载已发行的 ZIP，不能查看原稿或修改仓库。
        </DialogDescription>
      </DialogHeader>
      {issued ? (
        <div className="grid min-w-0 gap-3 rounded-md border border-primary/40 bg-primary/5 p-3">
          <strong className="flex items-center gap-2 break-all">
            <ShieldCheck size={16} />
            已创建 {issued.name}
          </strong>
          <p className="text-xs">请将密钥保存为 CI 机密 ALLIN_ASSETS_TOKEN，离开后无法再次查看。</p>
          <SecretActions secret={issued.token} />
          <Button size="sm" onClick={() => setIssued(null)}>
            已保存密钥
          </Button>
        </div>
      ) : revoking ? (
        <div role="alert" className="grid gap-3 rounded-md border border-destructive/50 p-3">
          <strong className="break-all">撤销「{revoking.name}」？</strong>
          <p>使用它的新下载会立即失败，本地已有缓存仍可用。请先确认构建环境已切换密钥。</p>
          <div className="flex justify-end gap-2">
            <Button disabled={busy} variant="outline" onClick={() => setRevoking(null)}>
              取消
            </Button>
            <Button disabled={busy} variant="destructive" onClick={() => void submit()}>
              确认撤销
            </Button>
          </div>
        </div>
      ) : (
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <div className="flex flex-wrap items-end gap-2">
            <div className="grid min-w-32 flex-1 gap-2">
              <Label htmlFor="token-name">用途或构建环境</Label>
              <Input
                id="token-name"
                required
                maxLength={64}
                value={name}
                placeholder="例如 Forge CI"
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="grid w-24 gap-2">
              <Label htmlFor="token-days">有效天数</Label>
              <Input
                id="token-days"
                type="number"
                required
                min={1}
                max={90}
                value={days}
                onChange={(e) => setDays(e.target.value)}
              />
            </div>
            <Button disabled={!name.trim() || duplicate || busy || !tokens.data}>创建密钥</Button>
          </div>
          {duplicate ? (
            <span role="alert" className="text-xs text-destructive">
              已有同名有效密钥，请换一个名称以便区分。
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">
              有效期 1 至 90 天。轮换时先创建新密钥，替换 CI
              机密，确认新密钥有下载记录后再撤销旧密钥。
            </span>
          )}
        </form>
      )}
      <div className="flex items-center justify-between">
        <strong className="text-xs">本仓库密钥 · {items.length}</strong>
        <Button
          size="sm"
          variant="ghost"
          disabled={tokens.isFetching}
          onClick={() => void tokens.refetch()}
        >
          <RefreshCw />
          刷新记录
        </Button>
      </div>
      {tokens.isError ? (
        <p role="alert">无法读取密钥列表，请重试</p>
      ) : tokens.isLoading ? (
        <p>正在加载…</p>
      ) : !items.length ? (
        <p className="text-sm text-muted-foreground">尚未创建构建密钥</p>
      ) : null}
      <div className="max-h-64 overflow-y-auto">
        {items.map((t) => {
          const left = Date.parse(t.expiresAt) - Date.now()
          return (
            <div key={t.id} className="flex items-center justify-between gap-2 border-t py-3">
              <div className="min-w-0 space-y-1">
                <div className="flex gap-2">
                  <strong className="truncate" title={t.name}>
                    {t.name}
                  </strong>
                  <span className="shrink-0 text-xs text-muted-foreground">#{t.id.slice(-6)}</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  <span
                    className={
                      left <= 7 * 86400000 ? 'text-destructive' : 'text-[var(--ide-success)]'
                    }
                  >
                    {left <= 0 ? '已过期' : left <= 7 * 86400000 ? '即将到期' : '有效'}
                  </span>{' '}
                  · {formatTime(t.expiresAt)} 到期
                </p>
                <p className="text-xs text-muted-foreground">
                  {t.lastUsedAt
                    ? '最近请求 ' + t.lastVersion + ' · ' + formatTime(t.lastUsedAt)
                    : '暂无下载记录'}
                </p>
              </div>
              <Button
                aria-label={'撤销 ' + t.name}
                size="sm"
                variant="outline"
                disabled={busy || !!issued || !!revoking}
                onClick={() => setRevoking(t)}
              >
                撤销
              </Button>
            </div>
          )
        })}
      </div>
    </DialogContent>
  )
}
