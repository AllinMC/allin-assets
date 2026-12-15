import { eq } from 'drizzle-orm'
import type { AppDb } from '../../infrastructure/db/client'
import { settings } from '../../infrastructure/db/schema'

/** 平台配置（管理端维护的全局设置） */
export interface PlatformSettings {
  /** 公开注册开关（默认关闭） */
  registrationEnabled: boolean
  /** 默认组织配额：单对象大小上限（字节，null = 不限） */
  defaultQuotaObjectSize: number | null
  /** 默认组织配额：容量空间上限（字节，null = 不限） */
  defaultQuotaStorage: number | null
}

const KEY_REGISTRATION = 'registration.enabled'
const KEY_DEFAULT_OBJECT_SIZE = 'quota.default_object_size'
const KEY_DEFAULT_STORAGE = 'quota.default_storage'

function readValue(db: AppDb, key: string): string | undefined {
  return db.select().from(settings).where(eq(settings.key, key)).get()?.value
}

function parseNullableInt(value: string | undefined): number | null {
  if (value === undefined || value === '') return null
  const n = Number(value)
  return Number.isInteger(n) && n >= 0 ? n : null
}

/** 读取平台配置（未设置的项用默认值） */
export function getPlatformSettings(db: AppDb): PlatformSettings {
  return {
    registrationEnabled: readValue(db, KEY_REGISTRATION) === '1',
    defaultQuotaObjectSize: parseNullableInt(readValue(db, KEY_DEFAULT_OBJECT_SIZE)),
    defaultQuotaStorage: parseNullableInt(readValue(db, KEY_DEFAULT_STORAGE)),
  }
}

function writeValue(db: AppDb, key: string, value: string) {
  const existing = db.select().from(settings).where(eq(settings.key, key)).get()
  if (existing) {
    db.update(settings).set({ value }).where(eq(settings.key, key)).run()
  } else {
    db.insert(settings).values({ key, value }).run()
  }
}

/** 修改平台配置（只写传入的字段） */
export function patchPlatformSettings(db: AppDb, patch: Partial<PlatformSettings>) {
  if (patch.registrationEnabled !== undefined) {
    writeValue(db, KEY_REGISTRATION, patch.registrationEnabled ? '1' : '0')
  }
  if (patch.defaultQuotaObjectSize !== undefined) {
    writeValue(
      db,
      KEY_DEFAULT_OBJECT_SIZE,
      patch.defaultQuotaObjectSize === null ? '' : String(patch.defaultQuotaObjectSize),
    )
  }
  if (patch.defaultQuotaStorage !== undefined) {
    writeValue(
      db,
      KEY_DEFAULT_STORAGE,
      patch.defaultQuotaStorage === null ? '' : String(patch.defaultQuotaStorage),
    )
  }
}
