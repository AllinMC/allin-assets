import { useEffect, useState, useCallback } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { Button, Input } from '@allin-assets/ui'
import {
  Boxes,
  Building2,
  ChevronRight,
  Settings2,
  ShieldCheck,
  ScrollText,
  LogOut,
  RefreshCw,
  ArrowUpRight,
  CheckCircle2,
  LockKeyhole,
} from 'lucide-react'
import type { AdminSession, AccountSummary } from '@allin-assets/protocol'
import { ErrorLine, Loading, request, SessionContext } from './console'
import { Organizations, OrgDetail } from './organizations'
import { Administrators, Audit, Settings } from './platform'

function Brand() {
  return (
    <div className="brand">
      <span>
        <Boxes size={22} />
      </span>
      AllinAssets
    </div>
  )
}
function SignIn({ bootstrap, refresh }: { bootstrap: boolean; refresh: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [setup, setSetup] = useState(bootstrap)
  return (
    <div className="auth">
      <section className="auth-card">
        <Brand />
        <h1>{setup ? '设置首位管理员' : '登录管理端'}</h1>
        <p>{setup ? '完成初始化后，将关闭首次引导入口。' : '使用独立的平台管理员账号继续。'}</p>
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault()
            const form = new FormData(e.currentTarget)
            const login = {
              email: String(form.get('email')).trim(),
              password: String(form.get('password')),
            }
            setError('')
            setBusy(true)
            try {
              if (setup) {
                await request('/bootstrap', 'POST', {
                  ...login,
                  displayName: String(form.get('name')).trim(),
                })
                setSetup(false)
              }
              await request('/login', 'POST', login)
              refresh()
            } catch (e) {
              setError((e as Error).message)
            } finally {
              setBusy(false)
            }
          }}
        >
          {setup && (
            <label>
              管理员名称
              <Input name="name" required maxLength={64} autoComplete="name" />
            </label>
          )}
          <label>
            管理员邮箱
            <Input name="email" type="email" required autoComplete="username" />
          </label>
          <label>
            密码
            <Input
              name="password"
              type="password"
              required
              minLength={setup ? 8 : 1}
              maxLength={128}
              placeholder={setup ? '至少 8 个字符' : ''}
              autoComplete={setup ? 'new-password' : 'current-password'}
            />
          </label>
          <ErrorLine message={error} />
          <Button disabled={busy}>
            {busy ? '请稍候…' : setup ? '创建并登录' : '登录'}
            <ChevronRight />
          </Button>
          {setup && (
            <Button
              variant="ghost"
              type="button"
              onClick={() => {
                setSetup(false)
                setError('')
              }}
            >
              已有账号，返回登录
            </Button>
          )}
        </form>
        <a href="/" className="text-link">
          返回用户工作台
          <ArrowUpRight size={15} />
        </a>
      </section>
    </div>
  )
}
const links = [
  ['orgs', '组织管理', Building2],
  ['audit', '审计日志', ScrollText],
  ['admins', '管理员', ShieldCheck],
  ['settings', '平台设置', Settings2],
] as const

function Workspace({ admin, refresh }: { admin: AccountSummary; refresh: () => void }) {
  const [client] = useState(() => new QueryClient())
  const [hash, setHash] = useState(location.hash)
  const [message, notify] = useState('')
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [section, slug] = hash.slice(1).split('/')
  const active = links.find(([key]) => key === section) ?? links[0]
  useEffect(() => {
    const change = () => {
      setHash(location.hash)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', change)
    return () => {
      window.removeEventListener('hashchange', change)
      client.clear()
    }
  }, [client])
  useEffect(() => {
    const t = setTimeout(() => notify(''), 3500)
    return () => clearTimeout(t)
  }, [message])
  const org = slug && /^[a-z0-9-]{2,32}$/.test(slug) ? slug : undefined
  return (
    <SessionContext.Provider value={{ id: admin.id, expire: refresh, notify }}>
      <QueryClientProvider client={client}>
        <div className="layout">
          <aside>
            <Brand />
            <p className="nav-title">平台管理</p>
            <nav>
              {links.map(([key, label, Icon]) => (
                <a href={'#' + key} key={key} aria-current={active[0] === key ? 'page' : undefined}>
                  <Icon size={18} />
                  {label}
                </a>
              ))}
            </nav>
            <a href="/" className="workspace-link">
              <ArrowUpRight size={16} />
              用户工作台
            </a>
          </aside>
          <div className="canvas">
            <div className="topbar">
              <div className="where">
                <LockKeyhole size={15} /> 管理控制台 <ChevronRight size={14} />
                <b>{active[1]}</b>
              </div>
              <div className="top-tools">
                <Button
                  variant="ghost"
                  title="刷新数据"
                  aria-label="刷新数据"
                  onClick={() => {
                    client.clear()
                    setReload((r) => r + 1)
                  }}
                >
                  <RefreshCw />
                </Button>
                <span className="avatar">{admin.displayName.slice(0, 1)}</span>
                <strong>{admin.displayName}</strong>
                <Button
                  variant="ghost"
                  onClick={async () => {
                    try {
                      await request('/logout', 'POST')
                      location.hash = ''
                      refresh()
                    } catch {
                      setError('未能退出，请检查连接并重新退出')
                    }
                  }}
                >
                  <LogOut />
                  退出
                </Button>
              </div>
            </div>
            <main key={hash + ':' + reload}>
              <ErrorLine message={error} />
              {active[0] === 'audit' ? (
                <Audit org={org} />
              ) : active[0] === 'settings' ? (
                <Settings />
              ) : active[0] === 'admins' ? (
                <Administrators />
              ) : org ? (
                <OrgDetail slug={org} />
              ) : (
                <Organizations />
              )}
            </main>
          </div>
          {message && (
            <div className="toast" role="status">
              <CheckCircle2 size={17} />
              {message}
            </div>
          )}
        </div>
      </QueryClientProvider>
    </SessionContext.Provider>
  )
}
export function App() {
  const [session, setSession] = useState<AdminSession>()
  const [error, setError] = useState<Error>()
  const [version, setVersion] = useState(0)
  const refresh = useCallback(() => {
    setSession(undefined)
    setError(undefined)
    setVersion((v) => v + 1)
  }, [])
  useEffect(() => {
    let active = true
    const check = () =>
      request<AdminSession>('/session')
        .then((data) => {
          if (active) setSession(data)
        })
        .catch((e) => {
          if (active) {
            setError(e)
            setSession(undefined)
          }
        })
    void check()
    const resume = () => {
      if (document.visibilityState === 'visible') void check()
    }
    document.addEventListener('visibilitychange', resume)
    const timer = setInterval(resume, 60000)
    return () => {
      active = false
      clearInterval(timer)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [version])
  if (!session) return <Loading error={error} retry={refresh} />
  return session.admin ? (
    <Workspace key={session.admin.id} admin={session.admin} refresh={refresh} />
  ) : (
    <SignIn
      key={String(session.needsBootstrap)}
      bootstrap={session.needsBootstrap}
      refresh={refresh}
    />
  )
}
