import { useSyncExternalStore } from 'react'

/** 暂存区里的单个待提交素材（保存在当前页面会话内存中） */
export interface StagedAsset {
  id: string
  file: File
  path: string
  source: 'file' | 'folder' | 'zip'
}

/** 一个暂存区批次：支持同时创建多个，仅当前批次参与提交 */
export interface StagingBatch {
  id: string
  name: string
  rows: StagedAsset[]
  createdAt: number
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
    name: `暂存区 ${batchCounter}`,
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
  removeBatch: (id: string) => {
    const batches = state.batches.filter((batch) => batch.id !== id)
    const activeBatchId =
      state.activeBatchId === id ? (batches[batches.length - 1]?.id ?? null) : state.activeBatchId
    emit({ batches, activeBatchId })
  },
  addRows: (
    inputs: Array<{ file: File; path?: string; source?: StagedAsset['source'] }>,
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
    const rows = inputs.map(({ file, path, source }) => ({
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
  /** 退出登录等场景清空所有仓库的暂存区，避免跨账号遗留文件 */
  clearAll: () => {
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
