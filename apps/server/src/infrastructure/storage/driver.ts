/** 字节范围（闭区间） */
export interface ByteRange {
  start: number
  end: number
}

export interface StorageStat {
  size: number
}

/**
 * 可插拔存储后端（P1：local 磁盘 + S3 兼容）。
 * 对象用不透明 key 标识（本系统里是内容寻址路径），驱动只负责字节读写。
 */
export interface StorageDriver {
  /** 驱动名（local / s3） */
  readonly name: string
  /** 写入对象（同 key 覆盖，内容寻址下等价于幂等） */
  put(key: string, data: Uint8Array | ReadableStream<Uint8Array>): Promise<void>
  /** 读取对象（可按字节范围读取）；不存在返回 null */
  get(key: string, range?: ByteRange): Promise<ReadableStream<Uint8Array> | null>
  /** 对象元信息；不存在返回 null */
  stat(key: string): Promise<StorageStat | null>
  /** 删除对象（不存在也不报错） */
  delete(key: string): Promise<void>
}
