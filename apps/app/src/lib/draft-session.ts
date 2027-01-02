import { useSyncExternalStore } from 'react'
import { DraftConflict, readDraft, writeDraft } from './staging-db'
import type { StagingState } from './staging'

type Session = {
  key: string
  version: number
  status: 'loading' | 'ready' | 'writing' | 'failed' | 'conflict'
  snapshot?: StagingState
  queued?: StagingState
  error?: string
  job?: Promise<void>
  loaded: boolean
}
const sessions = new Map<string, Session>()
const observers = new Set<() => void>()
let revision = 0
function changed() {
  revision++
  for (const f of observers) f()
}
export function useDraftStatus() {
  useSyncExternalStore(
    (cb) => {
      observers.add(cb)
      return () => {
        observers.delete(cb)
      }
    },
    () => revision,
  )
  return active
}
let active: Session | undefined
export function selectSession(key: string | undefined) {
  active = key ? sessions.get(key) : undefined
  changed()
}
export async function loadSession(key: string) {
  const stored = sessions.get(key)
  if (stored && stored.loaded) return stored
  const session: Session = { key, status: 'loading', version: 0, loaded: false }
  sessions.set(key, session)
  try {
    const data = await readDraft(key)
    session.version = data?.version ?? 0
    session.snapshot = data?.state
    session.status = 'ready'
    session.loaded = true
  } catch {
    session.status = 'failed'
    session.error = '无法打开浏览器本地存储，已保留原草稿。请允许网站使用 IndexedDB 后重试。'
  }
  return session
}
export function saveDraft(next: StagingState) {
  const session = active
  if (!session || !session.loaded) return
  session.snapshot = next
  session.queued = next
  if (session.job || session.status === 'conflict') return
  session.status = 'writing'
  session.error = undefined
  changed()
  session.job = (async () => {
    try {
      while (session.queued) {
        const data = session.queued
        session.queued = undefined
        await writeDraft(session.key, session.version, data)
        session.version++
      }
      session.status = 'ready'
    } catch (e) {
      session.status = e instanceof DraftConflict ? 'conflict' : 'failed'
      session.error =
        e instanceof DraftConflict
          ? e.message
          : '保存失败，请检查磁盘和网站存储权限。刷新前请重试或下载文件。'
    } finally {
      session.job = undefined
      changed()
    }
  })()
}
export function retryDraft() {
  if (active?.snapshot) saveDraft(active.snapshot)
}
export function endSessions() {
  active = undefined
  sessions.clear()
  changed()
}
export function needsSave() {
  return [...sessions.values()].some((s) => s.loaded && s.status !== 'ready')
}
export async function flushSessions() {
  await Promise.all([...sessions.values()].map((session) => session.job))
  return !needsSave()
}
// 提交前也要通过版本检查，避免从未改动的旧标签页重复提交。
export async function reserveDraft() {
  const session = active
  if (!session?.snapshot) throw Error('暂存区未就绪')
  saveDraft(session.snapshot)
  await session.job
  if (session !== active || session.status !== 'ready') throw Error(session.error || '暂存区未就绪')
}
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (needsSave()) {
      e.preventDefault()
      e.returnValue = true
    }
  })
}
