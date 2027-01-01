import { zipSync, strToU8 } from 'fflate'

export const RECIPE = 'minecraft-textures-v1'
export const MAX_BYTES = 32 * 1024 * 1024
const MAX_FILES = 4096
const texturePattern =
  /^assets\/[a-z0-9_.-]+\/textures\/(?:[a-z0-9_.-]+\/)*[a-z0-9_.-]+\.png(?:\.mcmeta)?$/
export interface SnapshotFile {
  path: string
  sha256: string
  size: number
}

export class InvalidRelease extends Error {}

/** 只导出明确放在 Minecraft textures 目录下的运行贴图，原稿不进入发布包。 */
export function selectTextures(entries: SnapshotFile[]) {
  const paths = new Set<string>()
  const selected: SnapshotFile[] = []
  let bytes = 0
  for (const { path, size, sha256 } of entries) {
    if (!/^assets\/[^/]+\/textures\//.test(path)) continue
    if (
      path.length > 255 ||
      !texturePattern.test(path) ||
      path.split('/').some((part) => part === '.' || part === '..')
    ) {
      throw new InvalidRelease('不支持的运行资源路径：' + path)
    }
    bytes += size
    if (size <= 0 || bytes > MAX_BYTES || selected.length >= MAX_FILES)
      throw new InvalidRelease('单次发行仅支持非空文件，最多 4096 个文件、32 MiB')
    paths.add(path)
    selected.push({ path, sha256, size })
  }
  if (!paths.size) throw new InvalidRelease('没有可发行的 assets/<命名空间>/textures/**/*.png')
  for (const path of paths)
    if (path.endsWith('.mcmeta') && !paths.has(path.slice(0, -7)))
      throw new InvalidRelease('元数据缺少对应 PNG：' + path)
  return selected.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
}

/** ZIP 头使用固定本地年月日。版本、时间及操作者只在库内记录，同一组字节跨版本可去重。 */
export function packTextures(files: SnapshotFile[], content: Record<string, Uint8Array>) {
  const manifest = strToU8(JSON.stringify({ recipe: RECIPE, files }) + '\n')
  return zipSync(
    { 'META-INF/allin-assets.json': manifest, ...content },
    { level: 0, mtime: new Date(1980, 0, 1) },
  )
}
