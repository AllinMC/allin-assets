import { isBlockbenchProject } from '@allin-assets/api-client'

type JsonRecord = Record<string, unknown>
const privateKeys = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'editor_state',
  'history',
  'history_index',
  'save_path',
  'export_path',
  'relative_path',
  'reference_images',
  'export_options',
  'path',
  'file',
])

/** 通过工程编解码器交换内嵌内容，不从远端工程恢复宿主文件路径、撤销栈或工作区状态。 */
export function prepareProject(input: unknown): JsonRecord {
  const model = JSON.parse(
    JSON.stringify(input, (key, value: unknown) => {
      if (privateKeys.has(key)) return undefined
      if (key === 'source' && typeof value === 'string' && !value.startsWith('data:image/'))
        return undefined
      return value
    }),
  ) as JsonRecord
  if (!isBlockbenchProject(model)) throw Error('内容不是 Blockbench 工程，未打开或写入')
  const meta = (model.meta ?? {}) as JsonRecord
  if (typeof meta !== 'object' || Array.isArray(meta)) throw Error('工程头无效')
  model.meta = {
    ...meta,
    format_version: meta.format_version ?? meta.format ?? '5.0',
    model_format: meta.model_format ?? 'free',
  }
  return model
}
