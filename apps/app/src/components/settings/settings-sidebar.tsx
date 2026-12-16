import { Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { BlurFade, cn } from '@allin-assets/ui'
import {
  SETTINGS_ORG,
  SETTINGS_PERSONAL,
  SETTINGS_PRODUCT,
  type SettingsSectionItem,
} from '@/lib/settings-sections'

function letterOf(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || '?'
}

function matches(item: SettingsSectionItem, query: string): boolean {
  if (!query) return true
  return `${item.label} ${item.description} ${item.keywords}`.toLowerCase().includes(query)
}

/** 设置页面左侧栏：顶部搜索 + 分组的设置路由（个人 / 组织结构 / 产品） */
export function SettingsSidebar({ orgName }: { orgName: string | null }) {
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      )
        return
      event.preventDefault()
      inputRef.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const normalized = query.trim().toLowerCase()
  const personal = useMemo(
    () => SETTINGS_PERSONAL.filter((item) => matches(item, normalized)),
    [normalized],
  )
  const orgItems = useMemo(
    () => SETTINGS_ORG.filter((item) => matches(item, normalized)),
    [normalized],
  )
  const product = useMemo(
    () => SETTINGS_PRODUCT.filter((item) => matches(item, normalized)),
    [normalized],
  )
  const empty = personal.length + orgItems.length + product.length === 0

  return (
    <div className="ds-side-scroll set-side-scroll">
      <div className="set-side-search">
        <Search size={13} />
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索设置…"
          aria-label="搜索设置"
        />
        <kbd>/</kbd>
      </div>

      {empty && <div className="ds-side-empty">没有匹配的设置项</div>}

      {personal.length > 0 && (
        <BlurFade className="set-side-group" delay={0.02}>
          <div className="ds-side-section">个人</div>
          {personal.map((item) => (
            <NavLink
              key={item.id}
              to={`/settings/${item.id}`}
              className={({ isActive }) => cn('ds-side-link set-side-link', isActive && 'active')}
            >
              <item.icon size={14} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </BlurFade>
      )}

      {(orgItems.length > 0 || !normalized) && (
        <BlurFade className="set-side-group" delay={0.05}>
          <div className="ds-side-section">组织结构</div>
          <NavLink
            to="/settings"
            end
            className={({ isActive }) =>
              cn('ds-side-link set-side-link set-side-org', isActive && 'active')
            }
          >
            <span className="set-org-avatar">{letterOf(orgName ?? '当前组织')}</span>
            <span>{orgName ?? '当前组织'}</span>
          </NavLink>
          {orgItems.length > 0 && (
            <div className="set-side-tree">
              {orgItems.map((item) => (
                <NavLink
                  key={item.id}
                  to={`/settings/${item.id}`}
                  className={({ isActive }) =>
                    cn('ds-side-link set-side-link set-side-subitem', isActive && 'active')
                  }
                >
                  <item.icon size={13} />
                  <span>{item.label}</span>
                </NavLink>
              ))}
            </div>
          )}
        </BlurFade>
      )}

      {product.length > 0 && (
        <BlurFade className="set-side-group" delay={0.08}>
          <div className="ds-side-section">产品</div>
          {product.map((item) => (
            <NavLink
              key={item.id}
              to={`/settings/${item.id}`}
              className={({ isActive }) => cn('ds-side-link set-side-link', isActive && 'active')}
            >
              <item.icon size={14} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </BlurFade>
      )}
    </div>
  )
}
