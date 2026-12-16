import { useIsMobile } from '@/lib/use-media-query'
import { RepoWorkspace } from '@/components/repo/repo-workspace'
import { RepoPage as RepoLegacyPage } from './repo-page-legacy'

/** 仓库页：桌面端 / Web 使用统一的「资源管理器 × 版本管理」工作台；手机端暂时保留旧布局（后续单独设计） */
export function RepoPage() {
  const isMobile = useIsMobile()
  if (isMobile) return <RepoLegacyPage />
  return <RepoWorkspace />
}
