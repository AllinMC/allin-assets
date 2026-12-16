import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, KeyRound, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { api } from '@allin-assets/api-client'
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@allin-assets/ui'
import { formatTime } from '@/lib/format'

const EXPIRY_OPTIONS = [
  { value: 'never', label: '永不过期' },
  { value: '1', label: '1 天' },
  { value: '7', label: '7 天' },
  { value: '30', label: '30 天' },
]

/** CLI 个人访问令牌弹窗：列表、创建（明文只显示一次）、撤销 */
export function TokenDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [expiry, setExpiry] = useState('never')
  const [createdToken, setCreatedToken] = useState<string | null>(null)

  const tokensQuery = useQuery({
    queryKey: ['tokens'],
    queryFn: api.tokens,
    enabled: open,
  })
  const tokens = tokensQuery.data?.items ?? []

  const createToken = useMutation({
    mutationFn: () => {
      const days = expiry === 'never' ? 0 : Number(expiry)
      return api.createToken({
        name: name.trim(),
        expiresAt: days > 0 ? new Date(Date.now() + days * 86_400_000).toISOString() : undefined,
      })
    },
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ['tokens'] })
      setCreatedToken(data.token)
      setName('')
      toast.success('已创建访问令牌')
    },
    onError: (error: Error) => toast.error(error.message),
  })

  const deleteToken = useMutation({
    mutationFn: (id: string) => api.deleteToken(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['tokens'] })
      toast.success('已撤销访问令牌')
    },
    onError: (error: Error) => toast.error(error.message),
  })

  function handleCreate(event: FormEvent) {
    event.preventDefault()
    if (!name.trim() || createToken.isPending) return
    createToken.mutate()
  }

  async function handleCopy() {
    if (!createdToken) return
    try {
      await navigator.clipboard.writeText(createdToken)
      toast.success('已复制令牌')
    } catch {
      toast.error('复制失败，请手动选择复制')
    }
  }

  function handleOpenChange(next: boolean) {
    if (!next) setCreatedToken(null)
    onOpenChange(next)
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <KeyRound size={16} /> 访问令牌
          </DialogTitle>
          <DialogDescription>
            用于 CLI `aa login --token` 等场景；令牌明文只在创建时显示一次。
          </DialogDescription>
        </DialogHeader>

        {createdToken && (
          <div className="flex flex-col gap-2 rounded-md border border-primary/40 bg-primary/5 p-2.5">
            <div className="text-xs font-medium">新令牌（请立即复制）</div>
            <div className="flex items-center gap-2">
              <code className="min-w-0 flex-1 break-all rounded bg-background px-2 py-1.5 font-mono text-[11px]">
                {createdToken}
              </code>
              <Button type="button" size="sm" variant="outline" onClick={() => void handleCopy()}>
                <Copy size={13} /> 复制
              </Button>
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2">
          {tokensQuery.isLoading ? (
            <div className="py-6 text-center text-xs text-muted-foreground">正在加载令牌…</div>
          ) : tokens.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">还没有创建访问令牌</div>
          ) : (
            tokens.map((token) => (
              <div
                key={token.id}
                className="flex items-center gap-2 rounded-md border bg-background/60 px-2.5 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium">{token.name}</div>
                  <div className="text-[11px] text-muted-foreground">
                    创建于 {formatTime(token.createdAt)} ·{' '}
                    {token.expiresAt ? `到期 ${formatTime(token.expiresAt)}` : '永不过期'}
                  </div>
                </div>
                <Badge variant="outline" className="ide-rev-chip">
                  CLI
                </Badge>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`撤销令牌 ${token.name}`}
                  disabled={deleteToken.isPending}
                  onClick={() => deleteToken.mutate(token.id)}
                >
                  <Trash2 size={14} />
                </Button>
              </div>
            ))
          )}
        </div>

        <form onSubmit={handleCreate} className="flex flex-col gap-2 border-t pt-3">
          <Label htmlFor="token-name" className="flex items-center gap-1.5">
            <Plus size={13} /> 创建令牌
          </Label>
          <div className="flex gap-2">
            <Input
              id="token-name"
              placeholder="令牌名称，例如：我的笔记本"
              value={name}
              maxLength={64}
              onChange={(event) => setName(event.target.value)}
            />
            <Select value={expiry} onValueChange={setExpiry}>
              <SelectTrigger className="w-[110px]" aria-label="令牌有效期">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EXPIRY_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="submit" disabled={!name.trim() || createToken.isPending}>
              {createToken.isPending ? '创建中…' : '创建'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
