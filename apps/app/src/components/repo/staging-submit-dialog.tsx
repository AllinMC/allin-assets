import { Upload } from 'lucide-react'
import { Button } from '@allin-assets/ui'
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

import { DraftStatus } from '../studio/draft-status'
/** 提交当前修改列表 / 仅提交所选暂存素材的审批弹窗（Git 风格提交框） */
export function StagingSubmitDialog({
  open,
  onOpenChange,
  latestRevision,
  changelistName,
  rowCount,
  selectedCount,
  canWrite,
  pending,
  title,
  description,
  onTitleChange,
  onDescriptionChange,
  onSubmitAll,
  onSubmitSelected,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  latestRevision: number
  changelistName: string
  rowCount: number
  selectedCount: number
  canWrite: boolean
  pending: boolean
  title: string
  description: string
  onTitleChange: (value: string) => void
  onDescriptionChange: (value: string) => void
  onSubmitAll: () => void
  onSubmitSelected: () => void
}) {
  const partial = selectedCount > 0 && selectedCount < rowCount
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next)
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>提交修改列表审批</DialogTitle>
          <DialogDescription>
            基于主线 r{latestRevision} 创建审批单。当前修改列表「{changelistName}」共 {rowCount} 项
            {selectedCount > 0 ? `，已勾选 ${selectedCount} 项` : ''}。
          </DialogDescription>
          <DraftStatus />
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            onSubmitAll()
          }}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="staging-submit-title">提交说明</Label>
            <Input
              id="staging-submit-title"
              value={title}
              onChange={(event) => onTitleChange(event.target.value)}
              placeholder="例如：新增贴图与模型"
              disabled={!canWrite}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="staging-submit-desc">描述（可选）</Label>
            <Textarea
              id="staging-submit-desc"
              value={description}
              onChange={(event) => onDescriptionChange(event.target.value)}
              placeholder="补充说明…"
              rows={3}
              disabled={!canWrite}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => onOpenChange(false)}
            >
              取消
            </Button>
            {partial && (
              <Button
                type="button"
                variant="outline"
                disabled={!canWrite || pending}
                onClick={onSubmitSelected}
              >
                仅提交所选（{selectedCount} 项）
              </Button>
            )}
            <Button type="submit" disabled={!canWrite || pending || rowCount === 0}>
              <Upload size={13} /> {pending ? '上传中…' : '提交当前修改列表'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
