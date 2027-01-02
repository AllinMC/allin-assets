import { useState } from 'react'
import { Copy, Eye, EyeOff } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@allin-assets/ui'

export async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value)
    toast.success('已复制')
  } catch {
    toast.error('无法访问剪贴板，请手动复制或下载文件')
  }
}

/** 密钥仅保存在创建弹窗内。默认不向 DOM 输出明文。 */
export function SecretActions({ secret }: { secret: string }) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <code className="min-w-0 flex-1 select-all break-all rounded bg-background px-2 py-1.5 text-xs">
        {visible ? secret : '••••••••••••'}
      </code>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={visible ? '隐藏密钥' : '显示密钥'}
        onClick={() => setVisible(!visible)}
      >
        {visible ? <EyeOff /> : <Eye />}
      </Button>
      <Button type="button" size="sm" variant="outline" onClick={() => void copyText(secret)}>
        <Copy />
        复制密钥
      </Button>
    </div>
  )
}
