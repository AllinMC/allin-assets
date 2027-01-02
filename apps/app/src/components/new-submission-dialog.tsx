import { DraftStatus } from '@/components/studio/draft-status'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { FileUp, FolderOpen, Plus, Upload, X } from 'lucide-react'
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react'
import { toast } from 'sonner'
import { ACTION_META, formatBytes } from '@/lib/format'
import { staging, useStagingState } from '@/lib/staging'
import { importBrowserFiles } from '@/lib/staging-files'
import { submitStagedRows, validateStagedRows } from '@/lib/submission'
import { Badge, Button, cn } from '@allin-assets/ui'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Textarea,
} from '@allin-assets/ui'

async function addFilesToStaging(files: File[], baseDir?: string) {
  if (files.length === 0) return
  const { added, failed } = await importBrowserFiles(files, { baseDir })
  if (failed.length > 0) toast.error(`ZIP 解压失败：${failed.join('、')}`)
  if (added > 0) toast.success(`已加入暂存区：${added} 个素材`)
}

export function NewSubmissionDialog({
  open,
  onOpenChange,
  org,
  repo,
  latestRevision,
  existingPaths,
  initialFiles,
  initialDir,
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
  initialDir?: string
  onInitialFilesUsed?: () => void
  onCreated: () => void
}) {
  const stagingState = useStagingState()
  const queryClient = useQueryClient()
  const [dragActive, setDragActive] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const folderInput = useRef<HTMLInputElement>(null)
  const zipInput = useRef<HTMLInputElement>(null)

  const batches = stagingState.batches
  const activeBatch =
    batches.find((batch) => batch.id === stagingState.activeBatchId) ?? batches[0] ?? null
  const title = activeBatch?.title ?? ''
  const description = activeBatch?.description ?? ''
  const setTitle = (title: string) => {
    if (activeBatch) staging.describe(activeBatch.id, { title })
  }
  const setDescription = (description: string) => {
    if (activeBatch) staging.describe(activeBatch.id, { description })
  }
  const rows = activeBatch?.rows ?? []
  const totalSize = rows.reduce((sum, row) => sum + row.file.size, 0)

  useEffect(() => {
    if (open && stagingState.batches.length === 0) staging.ensureBatch()
  }, [open, org, repo, stagingState.batches.length])

  // 拖拽上传进来的文件追加进当前暂存区（默认落在当前浏览目录）
  useEffect(() => {
    if (!open || !initialFiles || initialFiles.length === 0) return
    void addFilesToStaging(initialFiles, initialDir)
    onInitialFilesUsed?.()
  }, [open, initialFiles, initialDir, onInitialFilesUsed])

  const mutation = useMutation({
    mutationFn: async () => {
      const id = activeBatch?.id
      await submitStagedRows({
        org,
        repo,
        title: title.trim(),
        description: description.trim() || undefined,
        latestRevision,
        existingPaths,
        rows,
      })
      return { id, rows }
    },
    onSuccess: (submitted) => {
      toast.success('已创建审批单，等待评审')
      if (submitted.id) staging.finishSubmission(submitted.id, submitted.rows)
      void queryClient.invalidateQueries({ queryKey: ['org', org] })
      void queryClient.invalidateQueries({ queryKey: ['repos', org] })
      void queryClient.invalidateQueries({ queryKey: ['repo', org, repo] })
      void queryClient.invalidateQueries({ queryKey: ['tree', org, repo] })
      void queryClient.invalidateQueries({ queryKey: ['submissions', org, repo] })
      void queryClient.invalidateQueries({ queryKey: ['commits', org, repo] })
      void queryClient.invalidateQueries({ queryKey: ['diff', org, repo] })
      onOpenChange(false)
      onCreated()
    },
    onError: (error: Error) => toast.error(error.message),
  })

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    void addFilesToStaging(Array.from(input.files ?? []), initialDir).finally(() => {
      input.value = ''
    })
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setDragActive(false)
    void addFilesToStaging(Array.from(event.dataTransfer.files), initialDir)
  }

  function validate(): boolean {
    if (!title.trim()) {
      toast.error('请填写提交说明')
      return false
    }
    const pathError = validateStagedRows(rows)
    if (pathError) {
      toast.error(pathError)
      return false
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
          <DraftStatus />
          <DialogDescription>
            素材先放进暂存区调整路径，再上传到对象存储并创建审批单（基线 r{latestRevision}
            ）。可用多个修改列表分批整理与提交，已存在的路径会自动按“修改”提交，支持多选文件、整文件夹与
            ZIP 自动解压。{initialDir ? ` 新加入素材默认落在 /${initialDir} 目录。` : ''}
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
            <div className="staging-tabs" role="tablist" aria-label="修改列表切换">
              {batches.map((batch) => {
                const active = batch.id === activeBatch?.id
                return (
                  <div key={batch.id} className={cn('staging-tab', active && 'on')}>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className="staging-tab-main"
                      onClick={() => staging.setActiveBatch(batch.id)}
                    >
                      {batch.name}
                      <span className="staging-tab-count">{batch.rows.length}</span>
                    </button>
                    <button
                      type="button"
                      className="staging-tab-close"
                      aria-label={`删除 ${batch.name}`}
                      onClick={() => {
                        if (!batch.rows.length || window.confirm('删除此修改列表及其服务端草稿？'))
                          staging.removeBatch(batch.id)
                      }}
                    >
                      <X size={11} />
                    </button>
                  </div>
                )
              })}
              <Button type="button" variant="ghost" size="xs" onClick={() => staging.createBatch()}>
                <Plus size={12} /> 新建修改列表
              </Button>
            </div>

            <div className="staging-actions">
              <input
                ref={fileInput}
                type="file"
                multiple
                className="hidden"
                onChange={handleInputChange}
              />
              <input
                ref={folderInput}
                type="file"
                multiple
                className="hidden"
                onChange={handleInputChange}
                {...{ webkitdirectory: '', directory: '' }}
              />
              <input
                ref={zipInput}
                type="file"
                accept=".zip,application/zip"
                className="hidden"
                onChange={handleInputChange}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileInput.current?.click()}
              >
                <FileUp size={13} /> 多选文件
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => folderInput.current?.click()}
              >
                <FolderOpen size={13} /> 整文件夹
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => zipInput.current?.click()}
              >
                <Upload size={13} /> 上传 ZIP
              </Button>
              <span className="staging-total">
                {rows.length} 项 · {formatBytes(totalSize)}
              </span>
            </div>

            <div
              className={cn('staging-drop', dragActive && 'dragging')}
              onDragOver={(event) => {
                event.preventDefault()
                setDragActive(true)
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={handleDrop}
            >
              {rows.length === 0 ? (
                <div className="staging-empty">
                  <FileUp size={20} />
                  <b>还没有暂存素材</b>
                  <span>支持多选文件、整文件夹、ZIP 自动解压；也可以把文件拖到这里。</span>
                </div>
              ) : (
                rows.map((row) => {
                  const path = row.path.trim()
                  const action = existingPaths.has(path) ? 'modify' : 'add'
                  return (
                    <div key={row.id} className="staging-row">
                      <Badge variant="outline" className={ACTION_META[action].className}>
                        {ACTION_META[action].letter}
                      </Badge>
                      <div className="staging-row-main">
                        <input
                          className="staging-row-path"
                          value={row.path}
                          onChange={(event) =>
                            activeBatch &&
                            staging.updateRowPath(activeBatch.id, row.id, event.target.value)
                          }
                          aria-label="目标路径"
                        />
                        <span className="staging-row-meta">
                          {row.file.name}
                          {row.source === 'zip'
                            ? ' · ZIP 解压'
                            : row.source === 'folder'
                              ? ' · 文件夹'
                              : ''}{' '}
                          · {formatBytes(row.file.size)}
                        </span>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        aria-label="移除"
                        onClick={() => activeBatch && staging.removeRow(activeBatch.id, row.id)}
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
