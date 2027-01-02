import { useWorkbench, current } from '../studio/workbench'
import { useState, type ReactNode } from 'react'
import {
  Calendar,
  ChevronDown,
  Circle,
  Clock,
  File,
  Folder,
  GitBranch,
  HardDrive,
  Hash,
  Info,
  List,
  Lock,
  Package,
  Pencil,
} from 'lucide-react'
import { cn } from '@allin-assets/ui'

export interface RepoDetailInfoItem {
  label: string
  value: ReactNode
}

function detailInfoIcon(label: string): ReactNode {
  switch (label) {
    case '类型':
      return <File size={13} />
    case '大小':
      return <HardDrive size={13} />
    case '创建日期':
      return <Calendar size={13} />
    case '修改日期':
      return <Clock size={13} />
    case '位置':
      return <Folder size={13} />
    case 'SHA-256':
      return <Hash size={13} />
    case '修订':
      return <GitBranch size={13} />
    case '状态':
      return <Circle size={13} />
    case '锁定':
      return <Lock size={13} />
    case '来源':
      return <Package size={13} />
    case '提交动作':
      return <Pencil size={13} />
    case '修改列表':
      return <List size={13} />
    default:
      return <Info size={13} />
  }
}

/**
 * 工作台共用的可停靠详情面板：单个预览框 + 文件标题 + 可折叠信息列表 + 页面自定义操作。
 * 版本选择统一由顶部页眉下拉承担，右侧不再提供版本页签。
 */
export function RepoDetailPanel({
  preview,
  icon,
  name,
  actions,
  info,
  extra,
  empty,
}: {
  preview?: ReactNode
  icon?: ReactNode
  name?: ReactNode
  actions?: ReactNode
  info?: RepoDetailInfoItem[]
  extra?: ReactNode
  empty?: ReactNode
}) {
  const studio = useWorkbench()
  const showingEditor = studio && current(studio, 'center')?.startsWith('doc:')
  const [infoOpen, setInfoOpen] = useState(true)

  if (empty) {
    return (
      <div className="ws-detail-panel ws-detail-panel-empty">
        <div className="ws-detail-empty">{empty}</div>
      </div>
    )
  }

  const items = info ?? []

  return (
    <div className="ws-detail-panel">
      {!showingEditor && <div className="ws-detail-preview ide-details-preview">{preview}</div>}
      {showingEditor && <div className="wb-file-caption">资源管理器所选文件</div>}
      <div className="ws-detail-file">
        {icon && <span className="ws-detail-file-icon">{icon}</span>}
        <span className="ws-detail-file-name" title={typeof name === 'string' ? name : undefined}>
          {name}
        </span>
        {actions && <span className="ws-detail-file-actions">{actions}</span>}
      </div>
      <button
        type="button"
        className="ws-detail-info-head"
        aria-expanded={infoOpen}
        onClick={() => setInfoOpen((open) => !open)}
      >
        <span>信息</span>
        <span className={cn('ws-detail-info-chev', infoOpen && 'open')}>
          <ChevronDown size={13} />
        </span>
      </button>
      {infoOpen && items.length > 0 && (
        <dl className="ws-detail-info-list">
          {items.map((item, index) => (
            <div key={`${item.label}-${index}`} className="ws-detail-info-row">
              <dt>
                <span className="ws-detail-info-icon" aria-hidden="true">
                  {detailInfoIcon(item.label)}
                </span>
                {item.label}
              </dt>
              <dd>{item.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {extra && <div className="ws-detail-extra">{extra}</div>}
    </div>
  )
}
