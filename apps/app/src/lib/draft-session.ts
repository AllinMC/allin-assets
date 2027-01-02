import { useSyncExternalStore } from 'react'
import { DraftConflict, channel, push, pull } from './draft-transport'
import type { StagingState } from './staging'

type Session = {
  key: string
  remote: ReturnType<typeof channel>
  restart?: { data: StagingState; id: string }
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
const loading = new Map<string, Promise<Session>>()
export async function loadSession(key: string, scope: string) {
  const stored = sessions.get(key)
  if (stored?.job) await stored.job
  if (stored?.loaded && stored.status !== 'ready') return stored
  const running = loading.get(key)
  if (running) return running
  const session: Session = { key, status: 'loading', loaded: false, remote: channel(scope, key) }
  sessions.delete(key)
  sessions.set(key, session)
  // 服务端仍是权威来源。内存只保留最近几份已确认的快照，失败和在途写入不能淘汰。
  for (const [id, old] of sessions) {
    if (sessions.size <= 5) break
    if (old !== active && old.status === 'ready') sessions.delete(id)
  }
  const job = (async () => {
    try {
      session.snapshot = await pull(session.remote, stored)
      session.loaded = true
      session.status = 'ready'
    } catch (e) {
      session.status = 'failed'
      session.error = '恢复服务端暂存失败。' + (e instanceof Error ? e.message : '请检查网络')
    } finally {
      loading.delete(key)
    }
    return session
  })()
  loading.set(key, job)
  return job
}
export function saveDraft(next: StagingState) {
  const session = active
  if (!session?.loaded) return
  session.snapshot = next
  session.queued = next
  if (session.job || session.status === 'conflict') return
  session.status = 'writing'
  session.error = undefined
  changed()
  session.job = (async () => {
    try {
      while (session.queued || session.restart) {
        // 合并一次拖动或连续输入产生的中间快照。
        await new Promise((resolve) => setTimeout(resolve, 180))
        const attempt = session.restart ?? { data: session.queued!, id: crypto.randomUUID() }
        if (session.queued === attempt.data) session.queued = undefined
        session.restart = attempt
        await push(session.remote, attempt.data, attempt.id)
        session.restart = undefined
      }
      session.status = 'ready'
      window.dispatchEvent(new Event('draft-synced'))
    } catch (e) {
      session.status = e instanceof DraftConflict ? 'conflict' : 'failed'
      if (!(e instanceof TypeError)) session.restart = undefined
      session.error =
        e instanceof DraftConflict
          ? e.message
          : '未同步。' + (e instanceof Error ? e.message : '请重试')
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
  loading.clear()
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
