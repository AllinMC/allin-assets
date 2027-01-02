import { endSessions, saveDraft, selectSession } from './draft-session'
import { useSyncExternalStore } from 'react'

/** 暂存区里的单个待提交素材（按账号和仓库在服务端保存） */
export interface StagedAsset {
  modelFormat?: 'bbmodel'
  id: string
  file: File
  path: string
  source: 'file' | 'folder' | 'zip'
  editBase?: { path: string; sha256: string | null }
}

/** 暂存区内的一个修改列表（changelist）：可创建多个，并可分批提交审批 */
export interface StagingBatch {
  id: string
  name: string
  rows: StagedAsset[]
  createdAt: number
  title?: string
  description?: string
}

export interface StagingState {
  batches: StagingBatch[]
  activeBatchId: string | null
}

const EMPTY_STATE: StagingState = { batches: [], activeBatchId: null }
let batchCounter = 0
let assetCounter = 0
let currentScope = ''
let state: StagingState = EMPTY_STATE
const scopes = new Map<string, StagingState>()
const listeners = new Set<() => void>()

function notify() {
  for (const listener of listeners) listener()
}

function emit(next: StagingState) {
  state = next
  if (currentScope) scopes.set(currentScope, next)
  saveDraft(next)
  notify()
}

function activateScope(scope: string) {
  if (scope === currentScope) return
  currentScope = scope
  state = scopes.get(scope) ?? { batches: [], activeBatchId: null }
  notify()
}

function makeBatch(): StagingBatch {
  batchCounter += 1
  return {
    id: `batch-${Date.now()}-${batchCounter}`,
    name: `修改列表 ${batchCounter}`,
    rows: [],
    createdAt: Date.now(),
  }
}

function createBatchInternal(): string {
  const batch = makeBatch()
  emit({ batches: [...state.batches, batch], activeBatchId: batch.id })
  return batch.id
}

export const staging = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  getSnapshot: () => state,
  /** 切换当前暂存区所属仓库（不同仓库之间互相隔离） */
  setScope: activateScope,
  scope: () => currentScope,
  restore(scope: string, key: string | undefined, snapshot?: StagingState) {
    scopes.clear()
    currentScope = scope
    state = snapshot ?? EMPTY_STATE
    batchCounter = Math.max(0, ...state.batches.map((b) => Number(b.name.match(/\d+$/)?.[0]) || 0))
    selectSession(key)
    notify()
  },
  describe(id: string, patch: { title?: string; description?: string }) {
    if (!state.batches.some((b) => b.id === id)) return
    emit({ ...state, batches: state.batches.map((b) => (b.id === id ? { ...b, ...patch } : b)) })
  },
  replaceFile(scope: string, id: string, file: File, expected: File) {
    if (scope !== currentScope) throw Error('仓库已切换')
    const row = state.batches.flatMap((b) => b.rows).find((r) => r.id === id)
    if (!row || row.file !== expected) throw Error('原暂存文件已变更或移除，请先下载当前编辑副本')
    emit({
      ...state,
      batches: state.batches.map((b) => ({
        ...b,
        rows: b.rows.map((r) => (r === row ? { ...r, file } : r)),
      })),
    })
  },
  edit(scope: string, path: string, file: File, sha256: string | null, modelFormat?: 'bbmodel') {
    if (scope !== currentScope) throw Error('仓库已切换，请重新打开文件')
    const id = staging.ensureBatch()
    const target = state.batches.find((b) => b.id === id)!
    const existing = target.rows.find((r) => r.path === path)
    if (
      existing &&
      (!existing.editBase || existing.editBase.sha256 !== sha256 || existing.editBase.path !== path)
    )
      throw Error('暂存区已有同名修改，请先处理该文件')
    const item: StagedAsset = {
      id: existing?.id ?? 'asset-' + Date.now() + '-' + assetCounter++,
      file,
      path,
      source: 'file',
      modelFormat,
      editBase: { path, sha256 },
    }
    emit({
      ...state,
      batches: state.batches.map((b) =>
        b.id !== id
          ? b
          : {
              ...b,
              rows: existing
                ? b.rows.map((r) => (r.id === existing.id ? item : r))
                : [...b.rows, item],
            },
      ),
    })
  },
  createBatch: createBatchInternal,
  /** 幂等保证当前仓库至少存在一个暂存区（StrictMode 重复 effect 不会创建多个） */
  ensureBatch: (): string => {
    if (state.activeBatchId && state.batches.some((batch) => batch.id === state.activeBatchId)) {
      return state.activeBatchId
    }
    if (state.batches.length > 0) {
      const firstId = state.batches[0]!.id
      emit({ ...state, activeBatchId: firstId })
      return firstId
    }
    return createBatchInternal()
  },
  setActiveBatch: (id: string) => {
    if (!state.batches.some((batch) => batch.id === id)) return
    emit({ ...state, activeBatchId: id })
  },
  /** 提交过程中新增、改名或替换的文件不属于上一次提交。 */
  finishSubmission(batchId: string, rows: StagedAsset[]) {
    const batch = state.batches.find((b) => b.id === batchId)
    if (!batch) return
    const snapshot = new Set(rows)
    const ids = batch.rows.filter((r) => snapshot.has(r)).map((r) => r.id)
    if (!ids.length) return
    if (ids.length === batch.rows.length) staging.removeBatch(batchId)
    else staging.removeRows(batchId, ids)
  },
  removeBatch: (id: string) => {
    const batches = state.batches.filter((batch) => batch.id !== id)
    const activeBatchId =
      state.activeBatchId === id ? (batches[batches.length - 1]?.id ?? null) : state.activeBatchId
    emit({ batches, activeBatchId })
  },
  addRows: (
    inputs: Array<{
      file: File
      path?: string
      source?: StagedAsset['source']
      modelFormat?: 'bbmodel'
    }>,
    batchId?: string,
  ): string | null => {
    if (inputs.length === 0) return state.activeBatchId
    let batches = state.batches
    let targetId =
      batchId && batches.some((batch) => batch.id === batchId)
        ? batchId
        : state.activeBatchId && batches.some((batch) => batch.id === state.activeBatchId)
          ? state.activeBatchId
          : null
    if (!targetId) {
      const batch = makeBatch()
      batches = [...batches, batch]
      targetId = batch.id
    }
    const rows = inputs.map(({ file, path, source, modelFormat }) => ({
      modelFormat,
      id: `asset-${Date.now()}-${assetCounter++}`,
      file,
      path: path ?? (file.webkitRelativePath || file.name),
      source: source ?? 'file',
    }))
    batches = batches.map((batch) =>
      batch.id === targetId ? { ...batch, rows: [...batch.rows, ...rows] } : batch,
    )
    emit({ batches, activeBatchId: targetId })
    return targetId
  },
  updateRowPath: (batchId: string, rowId: string, path: string) => {
    emit({
      ...state,
      batches: state.batches.map((batch) =>
        batch.id === batchId
          ? {
              ...batch,
              rows: batch.rows.map((row) => (row.id === rowId ? { ...row, path } : row)),
            }
          : batch,
      ),
    })
  },
  removeRow: (batchId: string, rowId: string) => {
    emit({
      ...state,
      batches: state.batches.map((batch) =>
        batch.id === batchId
          ? { ...batch, rows: batch.rows.filter((row) => row.id !== rowId) }
          : batch,
      ),
    })
  },
  /** 批量移除修改列表里的素材，返回实际移除数量 */
  removeRows: (batchId: string, rowIds: string[]): number => {
    if (rowIds.length === 0) return 0
    const idSet = new Set(rowIds)
    const target = state.batches.find((batch) => batch.id === batchId)
    if (!target) return 0
    const removed = target.rows.filter((row) => idSet.has(row.id)).length
    if (removed === 0) return 0
    emit({
      ...state,
      batches: state.batches.map((batch) =>
        batch.id === batchId
          ? { ...batch, rows: batch.rows.filter((row) => !idSet.has(row.id)) }
          : batch,
      ),
    })
    return removed
  },
  /** 把选中素材从一个修改列表移动到另一个修改列表，返回实际移动数量 */
  moveRows: (fromBatchId: string, rowIds: string[], targetBatchId: string): number => {
    if (rowIds.length === 0 || fromBatchId === targetBatchId) return 0
    const source = state.batches.find((batch) => batch.id === fromBatchId)
    const target = state.batches.find((batch) => batch.id === targetBatchId)
    if (!source || !target) return 0
    const idSet = new Set(rowIds)
    const moving = source.rows.filter((row) => idSet.has(row.id))
    if (moving.length === 0) return 0
    const movedIds = new Set(moving.map((row) => row.id))
    emit({
      ...state,
      batches: state.batches.map((batch) => {
        if (batch.id === fromBatchId) {
          return { ...batch, rows: batch.rows.filter((row) => !movedIds.has(row.id)) }
        }
        if (batch.id === targetBatchId) {
          return { ...batch, rows: [...batch.rows, ...moving] }
        }
        return batch
      }),
    })
    return moving.length
  },
  /** 退出时仅释放内存会话。服务器保留该账号的草稿 */
  clearAll: () => {
    endSessions()
    scopes.clear()
    currentScope = ''
    state = EMPTY_STATE
    notify()
  },
}

export function useStagingState(): StagingState {
  return useSyncExternalStore(staging.subscribe, staging.getSnapshot, staging.getSnapshot)
}

export function resetStagingForTests() {
  batchCounter = 0
  assetCounter = 0
  staging.clearAll()
}
