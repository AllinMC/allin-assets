import { useMutation } from '@tanstack/react-query'
import { FileUp, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { api, sha256Hex, type SubmissionChange } from '@allin-assets/api-client'
import { ACTION_META } from '@/lib/format'
import { Badge } from '@allin-assets/ui'
import { Button } from '@allin-assets/ui'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@allin-assets/ui'
import { Input } from '@allin-assets/ui'
import { Label } from '@allin-assets/ui'
import { Textarea } from '@allin-assets/ui'

interface UploadRow {
  id: number
  file: File
  path: string
}

export function NewSubmissionDialog({
  open,
  onOpenChange,
  org,
  repo,
  latestRevision,
  existingPaths,
  initialFiles,
  onInitialFilesUsed,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  org: string
  repo: string
  latestRevision: number
  existingPaths: Set<string>
  initialFiles?: File[]
  onInitialFilesUsed?: () => void
  onCreated: () => void
}) {
  const [rows, setRows] = useState<UploadRow[]>([])
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const nextId = useRef(1)
  const fileInput = useRef<HTMLInputElement>(null)

  // 拖拽上传：把拖入的文件追加进待上传列表
  useEffect(() => {
    if (!open || !initialFiles || initialFiles.length === 0) return
    const next: UploadRow[] = initialFiles.map((file) => ({
      id: nextId.current++,
      file,
      path: file.webkitRelativePath || file.name,
    }))
    setRows((prev) => [...prev, ...next])
    onInitialFilesUsed?.()
  }, [open, initialFiles, onInitialFilesUsed])

  const mutation = useMutation({
    mutationFn: async () => {
      // 先在浏览器内计算 sha256，再通过 objects/batch 协商：已存在的对象跳过上传
      const prepared = []
      for (const row of rows) {
        const path = row.path.trim()
        const buffer = await row.file.arrayBuffer()
        const sha256 = await sha256Hex(buffer)
        prepared.push({ row, path, buffer, sha256 })
      }
      const batch = await api.objectsBatch(org, repo, {
        operation: 'upload',
        objects: prepared.map((item) => ({ sha256: item.sha256, size: item.buffer.byteLength })),
      })
      const needUpload = new Set(
        batch.objects.filter((item) => item.actions.upload).map((item) => item.sha256),
      )
      const changes: SubmissionChange[] = []
      const uploaded = new Set<string>()
      for (const item of prepared) {
        if (needUpload.has(item.sha256) && !uploaded.has(item.sha256)) {
          uploaded.add(item.sha256)
          await api.uploadObject(org, repo, item.sha256, new Uint8Array(item.buffer))
        }
        changes.push({
          path: item.path,
          action: existingPaths.has(item.path) ? 'modify' : 'add',
          sha256: item.sha256,
        })
      }
      return api.createSubmission(org, repo, {
        title: title.trim(),
        description: description.trim() || undefined,
        baseRevision: latestRevision,
        changes,
      })
    },
    onSuccess: () => {
      toast.success('已创建审批单，等待评审')
      setRows([])
      setTitle('')
      setDescription('')
      onOpenChange(false)
      onCreated()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  function handleFiles(fileList: FileList | null) {
    if (!fileList) return
    const next: UploadRow[] = []
    for (const file of Array.from(fileList)) {
      next.push({ id: nextId.current++, file, path: file.webkitRelativePath || file.name })
    }
    setRows((prev) => [...prev, ...next])
    if (fileInput.current) fileInput.current.value = ''
  }

  function validate(): boolean {
    if (!title.trim()) {
      toast.error('请填写提交说明')
      return false
    }
    if (rows.length === 0) {
      toast.error('请选择要上传的文件')
      return false
    }
    const seen = new Set<string>()
    for (const row of rows) {
      const path = row.path.trim()
      if (
        !path ||
        path.startsWith('/') ||
        path.endsWith('/') ||
        path.includes('..') ||
        path.includes('\\')
      ) {
        toast.error(`非法路径：${row.path || '（空）'}`)
        return false
      }
      if (seen.has(path)) {
        toast.error(`路径重复：${path}`)
        return false
      }
      seen.add(path)
    }
    return true
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!validate()) return
    mutation.mutate()
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!mutation.isPending) onOpenChange(next)
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>上传并提交</DialogTitle>
          <DialogDescription>
            文件先上传到对象存储，再创建一张审批单（基线 r{latestRevision}
            ）。已存在的路径会自动按“修改”提交。
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="submission-title">提交说明</Label>
            <Input
              id="submission-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="例如：新增贴图与模型"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="submission-desc">描述（可选）</Label>
            <Textarea
              id="submission-desc"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="补充说明…"
              rows={2}
            />
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <Label>文件</Label>
              <input
                ref={fileInput}
                type="file"
                multiple
                className="hidden"
                onChange={(event) => handleFiles(event.target.files)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInput.current?.click()}
              >
                <FileUp />
                选择文件
              </Button>
            </div>
            <div className="flex max-h-56 flex-col gap-2 overflow-y-auto rounded-lg border bg-muted/20 p-2">
              {rows.length === 0 ? (
                <div className="flex flex-col items-center gap-1 py-6 text-center text-xs text-muted-foreground">
                  <FileUp className="size-5" />
                  还没有选择文件
                </div>
              ) : (
                rows.map((row) => {
                  const path = row.path.trim()
                  const action = existingPaths.has(path) ? 'modify' : 'add'
                  return (
                    <div
                      key={row.id}
                      className="flex items-center gap-2 rounded-md border bg-background/60 p-2"
                    >
                      <Badge variant="outline" className={ACTION_META[action].className}>
                        {ACTION_META[action].letter}
                      </Badge>
                      <input
                        className="min-w-0 flex-1 bg-transparent font-mono text-xs outline-none"
                        value={row.path}
                        onChange={(event) =>
                          setRows((prev) =>
                            prev.map((item) =>
                              item.id === row.id ? { ...item, path: event.target.value } : item,
                            ),
                          )
                        }
                        aria-label="目标路径"
                      />
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        {row.file.name}
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label="移除"
                        onClick={() => setRows((prev) => prev.filter((item) => item.id !== row.id))}
                      >
                        <X />
                      </Button>
                    </div>
                  )
                })
              )}
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={mutation.isPending}
            >
              取消
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? '上传中…' : '上传并提交'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
