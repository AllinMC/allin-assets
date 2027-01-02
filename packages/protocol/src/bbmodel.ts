/** 识别 Blockbench 工程结构。普通方块模型也有 elements，动画文件也有 animations。 */
function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}
export function isBlockbenchProject(value: unknown): boolean {
  if (!record(value) || !Array.isArray(value.elements)) return false
  const meta = value.meta
  const header =
    record(meta) &&
    (typeof meta.model_format === 'string' ||
      typeof meta.format_version === 'string' ||
      typeof meta.format === 'string')
  if (header && Array.isArray(value.outliner)) return true
  const shape = value.elements.some(
    (e) =>
      record(e) &&
      typeof e.uuid === 'string' &&
      ((Array.isArray(e.from) && Array.isArray(e.to)) || record(e.vertices)),
  )
  return (
    shape &&
    (header ||
      (Array.isArray(value.outliner) &&
        (Array.isArray(value.groups) ||
          Array.isArray(value.textures) ||
          Array.isArray(value.animations))))
  )
}
export async function detectBlockbench(file: Blob): Promise<boolean> {
  if (!file.size || file.size > 32 * 1024 ** 2) return false
  const prefix = await file.slice(0, 512).text()
  if (!prefix.trimStart().startsWith('{') && prefix.trim()) return false
  try {
    return isBlockbenchProject(JSON.parse(await file.text()))
  } catch {
    return false
  }
}
