import {
  BarChart3,
  Bell,
  Gauge,
  GitBranch,
  GitCommitHorizontal,
  KeyRound,
  Keyboard,
  LayoutGrid,
  Link2,
  Lock,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Terminal,
  Users,
  type LucideIcon,
} from 'lucide-react'

export interface SettingsSectionItem {
  id: string
  label: string
  icon: LucideIcon
  description: string
  keywords: string
}

export const SETTINGS_PERSONAL: SettingsSectionItem[] = [
  {
    id: 'preferences',
    label: '偏好设置',
    icon: SlidersHorizontal,
    description: '配置界面主题与显示偏好。',
    keywords: '外观 主题 浅色 深色 跟随系统 preference theme',
  },
  {
    id: 'shortcuts',
    label: '键盘快捷键',
    icon: Keyboard,
    description: '查看全局快捷键与键盘操作。',
    keywords: '快捷键 键盘 shortcut keyboard',
  },
  {
    id: 'notifications',
    label: '通知',
    icon: Bell,
    description: '管理审批、成员与系统通知。',
    keywords: '通知 提醒 notification bell',
  },
  {
    id: 'connections',
    label: '连接',
    icon: Link2,
    description: '管理访问令牌与外部连接。',
    keywords: '连接 令牌 token 接入 connection',
  },
  {
    id: 'analytics',
    label: '我的分析',
    icon: BarChart3,
    description: '查看你的组织与账号概况。',
    keywords: '分析 统计 数据 analytics usage',
  },
]

export const SETTINGS_ORG: SettingsSectionItem[] = [
  {
    id: 'org-general',
    label: '一般情况',
    icon: SlidersHorizontal,
    description: '当前组织的基础信息与我的角色。',
    keywords: '组织 一般情况 基本 信息 general',
  },
  {
    id: 'org-members',
    label: '成员与权限',
    icon: Users,
    description: '查看组织成员、角色与成员管理入口。',
    keywords: '成员 权限 角色 members role',
  },
  {
    id: 'org-quota',
    label: '配额与用量',
    icon: Gauge,
    description: '查看组织的单对象与存储容量限制。',
    keywords: '配额 用量 容量 存储 quota storage',
  },
  {
    id: 'org-tokens',
    label: '访问令牌',
    icon: KeyRound,
    description: '管理 CLI 个人访问令牌。',
    keywords: '访问令牌 token cli 凭证',
  },
  {
    id: 'org-limits',
    label: '使用与限制',
    icon: ShieldCheck,
    description: '查看当前角色在组织内的权限边界。',
    keywords: '限制 权限 角色 使用 limits security',
  },
]

export const SETTINGS_PRODUCT: SettingsSectionItem[] = [
  {
    id: 'product-assets',
    label: '资产浏览',
    icon: LayoutGrid,
    description: '目录 / 分类导航、多视图与素材预览。',
    keywords: '资产 素材 浏览 文件 files assets',
  },
  {
    id: 'product-review',
    label: '提交与审批',
    icon: GitCommitHorizontal,
    description: '提交、评审、审批与合并主线的流程说明。',
    keywords: '提交 审批 评审 review submission merge',
  },
  {
    id: 'product-versioning',
    label: '版本控制',
    icon: GitBranch,
    description: '线性修订历史、版本切换与只读查看。',
    keywords: '版本 修订 历史 git revision',
  },
  {
    id: 'product-locks',
    label: '文件锁',
    icon: Lock,
    description: '路径级独占锁与过期回收。',
    keywords: '文件锁 锁定 lock',
  },
  {
    id: 'product-search',
    label: 'Search Everywhere',
    icon: Search,
    description: '全局搜索与键盘导航。',
    keywords: '搜索 search 命令 palette',
  },
  {
    id: 'product-cli',
    label: 'CLI 与接口',
    icon: Terminal,
    description: '命令行工具与访问令牌的使用说明。',
    keywords: 'cli aa 命令 接口 api',
  },
]

export const ALL_SETTINGS_SECTIONS: SettingsSectionItem[] = [
  ...SETTINGS_PERSONAL,
  ...SETTINGS_ORG,
  ...SETTINGS_PRODUCT,
]

export function findSettingsSection(id: string): SettingsSectionItem | undefined {
  return ALL_SETTINGS_SECTIONS.find((item) => item.id === id)
}
