import { useQuery } from '@tanstack/react-query'
import { ChevronRight, KeyRound } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { api } from '@allin-assets/api-client'
import {
  AnimatedGradientText,
  Badge,
  BlurFade,
  Button,
  DotPattern,
  MagicCard,
  useTheme,
  type Theme,
} from '@allin-assets/ui'
import { TokenDialog } from '@/components/token-dialog'
import {
  findSettingsSection,
  SETTINGS_PERSONAL,
  SETTINGS_PRODUCT,
  type SettingsSectionItem,
} from '@/lib/settings-sections'

const THEME_OPTIONS: { value: Theme; label: string }[] = [
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
  { value: 'system', label: '跟随系统' },
]

const MAGIC_CARD_PROPS = {
  gradientSize: 260,
  gradientColor: 'rgba(56, 113, 225, 0.08)',
  gradientFrom: '#3871e1',
  gradientTo: '#8b5cf6',
  gradientOpacity: 0.85,
} as const

const LEGACY_ORG_SETTINGS = new Set([
  'org-general',
  'org-members',
  'org-quota',
  'org-tokens',
  'org-limits',
])

function SettingsRow({ item }: { item: SettingsSectionItem }) {
  const Icon = item.icon
  return (
    <Link to={`/settings/${item.id}`} className="set-row">
      <span className="set-row-icon">
        <Icon size={17} />
      </span>
      <span className="set-row-label">{item.label}</span>
      <ChevronRight size={15} className="set-row-chev" />
    </Link>
  )
}

function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="set-info-row">
      <span>{label}</span>
      <b>{children}</b>
    </div>
  )
}

function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="set-kbd">{children}</kbd>
}

/** 设置页：个人偏好与产品配置（组织设置已迁移到组织首页内） */
export function SettingsPage() {
  const { section: sectionParam } = useParams()
  const { theme, setTheme } = useTheme()
  const [tokensOpen, setTokensOpen] = useState(false)

  const meQuery = useQuery({ queryKey: ['me'], queryFn: api.me })
  const section = sectionParam ? findSettingsSection(sectionParam) : undefined
  const legacyOrgSlug = meQuery.data?.orgs[0]?.slug

  const themeLabel = theme === 'light' ? '浅色' : theme === 'dark' ? '深色' : '跟随系统'

  // 旧的组织设置地址兼容：转到组织首页的页内「设置」标签
  if (sectionParam && LEGACY_ORG_SETTINGS.has(sectionParam) && legacyOrgSlug) {
    return <Navigate to={`/${legacyOrgSlug}?tab=settings`} replace />
  }

  const renderSectionContent = (item: SettingsSectionItem): ReactNode => {
    if (item.id === 'preferences') {
      return (
        <div className="set-detail-pad">
          <div className="set-pref-title">外观主题</div>
          <div className="set-pref-desc">当前：{themeLabel}</div>
          <div className="set-theme-actions">
            {THEME_OPTIONS.map((option) => (
              <Button
                key={option.value}
                type="button"
                size="sm"
                variant={theme === option.value ? 'default' : 'outline'}
                onClick={() => setTheme(option.value)}
              >
                {option.label}
              </Button>
            ))}
          </div>
        </div>
      )
    }

    if (item.id === 'shortcuts') {
      return (
        <>
          <InfoRow label="唤起 Search Everywhere">
            <span className="set-kbd-row">
              <Kbd>双击 Shift</Kbd>
              <Kbd>⌘K / Ctrl K</Kbd>
            </span>
          </InfoRow>
          <InfoRow label="展开 / 收起侧边栏">
            <Kbd>⌘B / Ctrl B</Kbd>
          </InfoRow>
          <InfoRow label="搜索设置">
            <Kbd>/</Kbd>
          </InfoRow>
          <InfoRow label="结果导航">
            <span>↑ ↓ 选择 · ↵ 打开 · esc 关闭</span>
          </InfoRow>
        </>
      )
    }

    if (item.id === 'notifications') {
      return (
        <>
          <InfoRow label="审批动态">审批通过、拒绝与合并的站内提示</InfoRow>
          <InfoRow label="成员变更">成员加入与角色调整的站内提示</InfoRow>
          <InfoRow label="通知方式">
            <Badge variant="outline">站内提示</Badge>
          </InfoRow>
        </>
      )
    }

    if (item.id === 'connections') {
      return (
        <>
          <div className="set-detail-note">
            使用个人访问令牌从 CLI 或外部脚本连接 AllinAssets；令牌仅创建时显示一次明文。
          </div>
          <div className="set-actions-row">
            <Button size="sm" variant="outline" onClick={() => setTokensOpen(true)}>
              <KeyRound size={13} /> 打开访问令牌
            </Button>
          </div>
        </>
      )
    }

    if (item.id === 'analytics') {
      return (
        <>
          <InfoRow label="账号">{meQuery.data?.user.displayName ?? '—'}</InfoRow>
          <InfoRow label="邮箱">{meQuery.data?.user.email ?? '—'}</InfoRow>
          <InfoRow label="已加入组织">{meQuery.data?.orgs.length ?? '…'} 个</InfoRow>
        </>
      )
    }

    if (item.id === 'product-assets') {
      return (
        <>
          <InfoRow label="导航层级">首页概览 → 仓库概览 → 仓库资源</InfoRow>
          <InfoRow label="视图模式">缩略图 / 图标 / 列表</InfoRow>
          <InfoRow label="支持预览">图片 / BBModel 三维与动作 / 音频波形 / 字体 / 文本</InfoRow>
          <div className="set-actions-row">
            <Button asChild size="sm" variant="outline">
              <Link to="/">查看首页概览</Link>
            </Button>
          </div>
        </>
      )
    }

    if (item.id === 'product-review') {
      return (
        <>
          <InfoRow label="流程">提交 → 评审 → 合并</InfoRow>
          <InfoRow label="审批状态">in_review / approved / rejected / merged</InfoRow>
          <InfoRow label="合并条件">审批通过且基线修订为当前最新修订</InfoRow>
        </>
      )
    }

    if (item.id === 'product-versioning') {
      return (
        <>
          <InfoRow label="主线">main · 线性修订 r1..rN</InfoRow>
          <InfoRow label="历史版本">任意修订可只读浏览</InfoRow>
          <InfoRow label="差异对比">相邻修订差异与提交详情</InfoRow>
        </>
      )
    }

    if (item.id === 'product-locks') {
      return (
        <>
          <InfoRow label="锁粒度">仓库路径级独占锁</InfoRow>
          <InfoRow label="默认时长">24 小时（可续期）</InfoRow>
          <InfoRow label="冲突规则">他人持锁时阻止提交与合并</InfoRow>
        </>
      )
    }

    if (item.id === 'product-search') {
      return (
        <>
          <InfoRow label="唤起方式">
            <span className="set-kbd-row">
              <Kbd>双击 Shift</Kbd>
              <Kbd>⌘K / Ctrl K</Kbd>
            </span>
          </InfoRow>
          <InfoRow label="搜索范围">文件 / 修订 / 审批单 / 仓库 / 组织 / 操作</InfoRow>
          <InfoRow label="键盘导航">↑ ↓ 选择 · ↵ 打开 · esc 关闭</InfoRow>
        </>
      )
    }

    return (
      <>
        <InfoRow label="命令行工具">aa login / status / add / commit / log / diff</InfoRow>
        <InfoRow label="鉴权方式">个人访问令牌（访问令牌弹窗）</InfoRow>
      </>
    )
  }

  return (
    <main className="set-page">
      <header className="set-topbar">
        <span>设置</span>
      </header>
      <div className="set-scroll">
        <div className="set-content">
          {!sectionParam ? (
            <div className="set-view" key="overview">
              <BlurFade>
                <div className="set-hero ov-hero">
                  <DotPattern
                    className="ov-dots text-[var(--ide-muted)]"
                    width={22}
                    height={22}
                    glow
                    cr={1}
                  />
                  <h1>
                    <AnimatedGradientText
                      className="ov-gradient-title"
                      colorFrom="#3871e1"
                      colorTo="#8b5cf6"
                      speed={0.7}
                    >
                      {meQuery.data?.user.displayName ?? '设置'}
                    </AnimatedGradientText>
                  </h1>
                  <p>个人偏好和设置</p>
                </div>
              </BlurFade>
              <BlurFade delay={0.04}>
                <div className="set-section-head">
                  <h2>个人</h2>
                  <p>管理外观、快捷键、通知与连接</p>
                </div>
                <MagicCard className="set-card set-card-magic" {...MAGIC_CARD_PROPS}>
                  {SETTINGS_PERSONAL.map((item) => (
                    <SettingsRow key={item.id} item={item} />
                  ))}
                </MagicCard>
              </BlurFade>
              <BlurFade delay={0.08}>
                <div className="set-section-head">
                  <h2>产品</h2>
                  <p>配置核心产品和功能</p>
                </div>
                <MagicCard className="set-card set-card-magic" {...MAGIC_CARD_PROPS}>
                  {SETTINGS_PRODUCT.map((item) => (
                    <SettingsRow key={item.id} item={item} />
                  ))}
                </MagicCard>
              </BlurFade>
            </div>
          ) : !section ? (
            <BlurFade key="missing">
              <div className="set-hero">
                <h1>设置项不存在</h1>
                <p>找不到对应的设置页面。</p>
                <Button asChild size="sm" variant="outline">
                  <Link to="/settings">返回设置</Link>
                </Button>
              </div>
            </BlurFade>
          ) : (
            <div className="set-view" key={section.id}>
              <BlurFade>
                <div className="set-detail-head">
                  <span className="set-detail-icon">
                    <section.icon size={20} />
                  </span>
                  <div>
                    <Link to="/settings" className="set-back-link">
                      设置
                    </Link>
                    <h1>{section.label}</h1>
                    <p>{section.description}</p>
                  </div>
                </div>
              </BlurFade>
              <BlurFade delay={0.06}>
                <MagicCard className="set-card set-card-magic" {...MAGIC_CARD_PROPS}>
                  {renderSectionContent(section)}
                </MagicCard>
              </BlurFade>
            </div>
          )}
        </div>
      </div>

      <TokenDialog open={tokensOpen} onOpenChange={setTokensOpen} />
    </main>
  )
}
