import { useWorkbench } from '@/components/studio/workbench'
import { RepoWorkspace } from '@/components/repo/repo-workspace'
import { RepoPage as RepoLegacyPage } from './repo-page-legacy'

/** 仓库页：桌面端 / Web 使用统一的「资源管理器 × 版本管理」工作台；手机端暂时保留旧布局（后续单独设计） */
export function RepoPage() {
  const studio = useWorkbench()
  if (!studio) return <RepoLegacyPage />
  return <RepoWorkspace />
}
