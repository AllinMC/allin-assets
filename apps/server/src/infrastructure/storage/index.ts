import type { StorageDriver } from './driver'
import { LocalStorageDriver } from './local'
import { S3StorageDriver, type S3StorageOptions } from './s3'

export * from './driver'
export * from './local'
export * from './s3'

/** 存储配置（来自环境变量） */
export type StorageConfig =
  { driver: 'local'; root: string } | ({ driver: 's3' } & S3StorageOptions)

/** 按配置创建存储驱动 */
export function createStorageDriver(config: StorageConfig): StorageDriver {
  if (config.driver === 'local') return new LocalStorageDriver(config.root)
  return new S3StorageDriver(config)
}
