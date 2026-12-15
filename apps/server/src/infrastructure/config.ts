import type { StorageConfig } from './storage'

export interface ServerConfig {
  port: number
  databasePath: string
  storage: StorageConfig
  /** 对外地址（由部署方设置，可缺省） */
  publicUrl?: string
}

function required(env: Record<string, string | undefined>, key: string): string {
  const value = env[key]
  if (!value) throw new Error(`缺少环境变量 ${key}`)
  return value
}

/** 从环境变量读取服务端配置 */
export function loadConfig(env: Record<string, string | undefined> = process.env): ServerConfig {
  const driver = env.STORAGE_DRIVER ?? 'local'
  let storage: StorageConfig
  if (driver === 'local') {
    storage = { driver: 'local', root: env.STORAGE_ROOT ?? './data/objects' }
  } else if (driver === 's3') {
    storage = {
      driver: 's3',
      endpoint: required(env, 'S3_ENDPOINT'),
      bucket: required(env, 'S3_BUCKET'),
      region: env.S3_REGION ?? 'auto',
      accessKeyId: required(env, 'S3_ACCESS_KEY'),
      secretAccessKey: required(env, 'S3_SECRET_KEY'),
    }
  } else {
    throw new Error(`不支持的 STORAGE_DRIVER：${driver}`)
  }

  return {
    port: Number(env.PORT ?? 3000),
    databasePath: env.DATABASE_PATH ?? './data/allin.db',
    storage,
    publicUrl: env.PUBLIC_URL,
  }
}
