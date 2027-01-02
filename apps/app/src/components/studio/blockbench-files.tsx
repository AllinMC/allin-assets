import { useRef, useState } from 'react'
import { isBlockbenchProject } from '@allin-assets/api-client'
import { toast } from 'sonner'
import { serializeModel } from './rig'
import { FileDown, FileUp } from 'lucide-react'

/** 只在本地交换工程。保留原始仓库路径与扩展名，不向外站传送模型或会话。 */
export function BlockbenchFiles({
  path,
  current,
  url,
  replace,
  disabled,
}: {
  path: string
  current?: Blob
  url?: string
  replace?: (blob: Blob) => void
  disabled?: boolean
}) {
  const control = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const name = (path.split('/').pop() ?? 'model').replace(/\.(bbmodel|json)$/i, '') + '.bbmodel'
  async function exportProject() {
    setBusy(true)
    try {
      const response = current ? new Response(current) : await fetch(url!)
      if (!response.ok) throw Error('下载模型失败')
      const doc = await response.json()
      if (!isBlockbenchProject(doc)) throw Error('不是完整的 Blockbench 工程，请下载原件')
      const file = new Blob([serializeModel(doc)], { type: 'application/json' })
      const link = document.createElement('a')
      link.download = name
      link.href = URL.createObjectURL(file)
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : '导出失败')
    } finally {
      setBusy(false)
    }
  }
  async function importProject(file: File) {
    if (!replace) return
    setBusy(true)
    try {
      const doc = JSON.parse(await file.text())
      if (!isBlockbenchProject(doc)) throw Error('请选择包含模型数据的 Blockbench 工程')
      if (
        !confirm('将 ' + file.name + ' 暂存到 ' + path + '？当前暂存副本会被替换，主线保持不变。')
      )
        return
      replace(file)
    } catch (e) {
      toast.error(
        e instanceof SyntaxError ? '工程 JSON 无效' : e instanceof Error ? e.message : '导入失败',
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <button
        disabled={busy || disabled}
        onClick={() => void exportProject()}
        title="下载当前工程，用本机 Blockbench 及其插件编辑"
      >
        <FileDown />
        导出 .bbmodel
      </button>
      {replace && (
        <>
          <input
            ref={control}
            hidden
            type="file"
            accept=".bbmodel,.json"
            aria-label="选择 Blockbench 工程"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (file) void importProject(file)
            }}
          />
          <button
            disabled={busy || disabled}
            onClick={() => control.current?.click()}
            title="导入在 Blockbench 中保存的工程，保持仓库原路径"
          >
            <FileUp />
            导入修改
          </button>
        </>
      )}
    </>
  )
}
