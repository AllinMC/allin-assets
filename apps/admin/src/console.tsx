import { createContext, useContext, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@allin-assets/ui'
import { LoaderCircle, TriangleAlert } from 'lucide-react'

export const SessionContext = createContext<{
  id: string
  expire: () => void
  notify: (message: string) => void
}>({
  id: '',
  expire: () => {},
  notify: () => {},
})
type Session = ReturnType<typeof useSession>
function useSession() {
  return useContext(SessionContext)
}

export async function request<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  session?: Session,
  signal?: AbortSignal,
): Promise<T> {
  let response: Response
  try {
    response = await fetch('/api/v1/admin' + path, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
      headers: {
        'Content-Type': 'application/json',
        ...(session ? { 'X-Admin-Id': session.id } : {}),
      },
      body: JSON.stringify(body),
    })
  } catch {
    throw Error('连接中断，请检查网络后重试')
  }
  if (response.status === 401) session?.expire()
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) throw Error(data?.error?.message || '暂时无法完成请求，请重试')
  return data as T
}
export function useData<T>(path: string, search?: { query: string }) {
  const session = useSession()
  return useQuery<T>({
    queryKey: [session.id, path, search],
    queryFn: ({ signal }) => request(path, search ? 'POST' : 'GET', search, session, signal),
    retry: false,
    refetchOnWindowFocus: false,
  })
}
export function useWrite() {
  const session = useSession()
  const client = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function save(
    path: string,
    method: string,
    body: unknown,
    message: string,
    done?: () => void,
  ) {
    setBusy(true)
    setError('')
    try {
      await request(path, method, body, session)
      await client.invalidateQueries()
      done?.()
      session.notify(message)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return { save, busy, error }
}
export function ErrorLine({ message }: { message?: string }) {
  return message ? (
    <div role="alert" className="error">
      <TriangleAlert size={16} />
      {message}
    </div>
  ) : null
}
export function Loading({ error, retry }: { error?: Error | null; retry?: () => void }) {
  return error ? (
    <div className="empty">
      <ErrorLine message={error.message} />
      <Button variant="outline" onClick={retry}>
        重试
      </Button>
    </div>
  ) : (
    <div className="empty" role="status">
      <LoaderCircle className="spin" size={20} />
      正在加载…
    </div>
  )
}
export function PageTitle({
  title,
  children,
  lead,
}: {
  title: string
  lead: string
  children?: ReactNode
}) {
  return (
    <header className="page-title">
      <div>
        <h1>{title}</h1>
        <p>{lead}</p>
      </div>
      {children}
    </header>
  )
}
export function Modal({
  title,
  description,
  children,
  close,
  busy,
}: {
  title: string
  description: string
  children: ReactNode
  close: () => void
  busy: boolean
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close()
      }}
    >
      <DialogContent className="dialog-panel" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  )
}
export function bytes(n: number | null) {
  if (n === null) return '不限'
  const i = n === 0 ? 0 : Math.min(4, Math.floor(Math.log(n) / Math.log(1024)))
  return Number((n / 1024 ** i).toFixed(2)) + ' ' + ['B', 'KiB', 'MiB', 'GiB', 'TiB'][i]
}
export const dateTime = (iso: string) => new Date(iso).toLocaleString('zh-CN', { hour12: false })
