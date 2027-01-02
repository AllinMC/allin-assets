import type { StagingState } from './staging'

type RecordValue = { version: number; state: StagingState }
let database: Promise<IDBDatabase> | undefined
function connect() {
  if (!database) {
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open('allin-assets-staging', 1)
      open.onupgradeneeded = () => {
        open.result.createObjectStore('drafts')
      }
      open.onsuccess = () => {
        open.result.onversionchange = () => {
          open.result.close()
          database = undefined
        }
        resolve(open.result)
      }
      open.onerror = () => reject(open.error)
      open.onblocked = () => reject(Error('本地数据库被其他窗口占用'))
    })
    database.catch(() => {
      database = undefined
    })
  }
  return database
}
export async function readDraft(key: string): Promise<RecordValue | undefined> {
  const db = await connect()
  return new Promise((resolve, reject) => {
    const req = db.transaction('drafts').objectStore('drafts').get(key)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
export class DraftConflict extends Error {}
/** 修改列表和 File 对象由同一事务提交，旧标签页不能覆盖更新后的草稿。 */
export async function writeDraft(key: string, version: number, state: StagingState) {
  const db = await connect()
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('drafts', 'readwrite')
    const store = tx.objectStore('drafts')
    const read = store.get(key)
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error ?? Error('本地保存中断'))
    read.onsuccess = () => {
      if ((read.result?.version ?? 0) !== version) {
        reject(new DraftConflict('其他标签已修改此仓库的暂存区，请先导出本页修改再重新载入'))
        tx.abort()
        return
      }
      try {
        store.put({ version: version + 1, state }, key)
      } catch (e) {
        reject(e)
        tx.abort()
      }
    }
  })
}
