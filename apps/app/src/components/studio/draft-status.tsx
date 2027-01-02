import { staging } from '@/lib/staging'
import { CloudOff, HardDrive, LoaderCircle, RefreshCw } from 'lucide-react'
import { retryDraft, useDraftStatus } from '@/lib/draft-session'
export function DraftStatus() {
  const session = useDraftStatus()
  if (!session) return null
  const busy = session.status === 'writing'
  return (
    <span
      className={'draft-status ' + (session.error ? 'error' : '')}
      role="status"
      data-status={session.status}
      title={session.error ?? '保存在当前浏览器，按账号和仓库隔离。清除网站数据会移除本地草稿。'}
    >
      {session.error ? (
        <>
          <CloudOff size={14} />
          {session.error}
          {(session.status === 'conflict' || session.status === 'failed') && (
            <button
              type="button"
              onClick={() => {
                const batches = staging.getSnapshot().batches
                for (const batch of batches)
                  for (const row of batch.rows) {
                    const link = document.createElement('a')
                    link.href = URL.createObjectURL(row.file)
                    link.download = row.path.split('/').pop() || row.file.name
                    link.click()
                    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
                  }
              }}
            >
              下载本页文件
            </button>
          )}
          {session.status === 'failed' && (
            <button onClick={retryDraft} type="button">
              <RefreshCw size={13} />
              重试
            </button>
          )}
        </>
      ) : busy ? (
        <>
          <LoaderCircle size={14} className="animate-spin" />
          保存中…
        </>
      ) : (
        <>
          <HardDrive size={14} />
          已保存到此浏览器
        </>
      )}
    </span>
  )
}
