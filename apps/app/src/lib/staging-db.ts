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

/** 只在迁移成功后移除旧快照，避免删除旧版页面的后续修改。 */
export async function clearLegacy(key: string, version: number) {
  const db = await connect()
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('drafts', 'readwrite')
    const store = tx.objectStore('drafts')
    const request = store.get(key)
    request.onsuccess = () => {
      if (request.result?.version === version) store.delete(key)
    }
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
  })
}
