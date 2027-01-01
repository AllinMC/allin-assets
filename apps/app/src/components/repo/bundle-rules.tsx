import { Plus, Trash2 } from 'lucide-react'
import { Button, Input, Label } from '@allin-assets/ui'
import type { BundleRule } from '@allin-assets/api-client'

export type DraftRule = { from: string; to: string; include: string; exclude: string }
export const emptyRule: DraftRule = { from: '', to: '', include: '**/*', exclude: '' }
const patterns = (value: string) =>
  value
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)
export function readRules(rows: DraftRule[]): BundleRule[] {
  return rows.map(({ from, to, include, exclude }) => ({
    from: from.trim(),
    to: to.trim(),
    include: patterns(include),
    exclude: patterns(exclude),
  }))
}

export function BundleRules({
  rows,
  setRows,
  busy,
  folders,
}: {
  rows: DraftRule[]
  setRows: (rows: DraftRule[]) => void
  busy: boolean
  folders: string[]
}) {
  const fields = [
    ['from', '来源目录', '留空使用仓库根目录'],
    ['to', '包内目录', '留空放在包根目录'],
    ['include', '包含', '**/*.ogg, sounds.json'],
    ['exclude', '排除', 'drafts/**, **/*.psd'],
  ] as const
  return (
    <fieldset disabled={busy} className="grid min-w-0 gap-2">
      <div className="flex items-center justify-between gap-2">
        <strong>目录映射</strong>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={rows.length >= 32}
          onClick={() => setRows([...rows, { ...emptyRule }])}
        >
          <Plus />
          添加规则
        </Button>
      </div>
      <datalist id="rule-folders">
        {folders.map((f) => (
          <option key={f} value={f} />
        ))}
      </datalist>
      {rows.map((row, i) => (
        <div key={i} className="grid min-w-0 gap-2 rounded-md border bg-muted/30 p-3">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>规则 {i + 1}</span>
            {rows.length > 1 && (
              <Button
                size="icon-xs"
                variant="ghost"
                type="button"
                aria-label={'删除规则 ' + (i + 1)}
                onClick={() => setRows(rows.filter((_, n) => n !== i))}
              >
                <Trash2 />
              </Button>
            )}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {fields.map(([key, label, placeholder]) => {
              const id = 'rule-' + i + '-' + key
              return (
                <div key={key} className="grid min-w-0 gap-1">
                  <Label htmlFor={id}>{label}</Label>
                  <Input
                    id={id}
                    value={row[key]}
                    list={key === 'from' ? 'rule-folders' : undefined}
                    maxLength={key === 'to' || key === 'from' ? 512 : 4096}
                    placeholder={placeholder}
                    onChange={(e) =>
                      setRows(rows.map((r, n) => (n === i ? { ...r, [key]: e.target.value } : r)))
                    }
                  />
                </div>
              )
            })}
          </div>
        </div>
      ))}
      <span className="text-xs text-muted-foreground">
        相对来源目录匹配，多个条件用英文逗号分隔。* 匹配单层，** 跨目录，? 匹配单字符。排除优先。
      </span>
    </fieldset>
  )
}
