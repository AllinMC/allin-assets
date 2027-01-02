import { Search } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { BlurFade, cn } from '@allin-assets/ui'
import {
  SETTINGS_PERSONAL,
  SETTINGS_PRODUCT,
  type SettingsSectionItem,
} from '@/lib/settings-sections'

function matches(item: SettingsSectionItem, query: string): boolean {
  if (!query) return true
  return `${item.label} ${item.description} ${item.keywords}`.toLowerCase().includes(query)
}

/** 设置页面左侧栏：顶部搜索 + 个人 / 产品设置路由（组织设置已迁移到组织首页） */
export function SettingsSidebar() {
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
      if (event.defaultPrevented || event.isComposing || document.querySelector('[role="dialog"]'))
        return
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
  const product = useMemo(
    () => SETTINGS_PRODUCT.filter((item) => matches(item, normalized)),
    [normalized],
  )
  const empty = personal.length + product.length === 0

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

      {product.length > 0 && (
        <BlurFade className="set-side-group" delay={0.05}>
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
