import { zipSync, strToU8 } from 'fflate'

import { RECIPE, type SnapshotFile } from '@allin-assets/protocol'
export {
  InvalidRelease,
  selectTextures,
  RECIPE,
  MAX_BYTES,
  type SnapshotFile,
} from '@allin-assets/protocol'

/** ZIP 头使用固定本地年月日。版本、时间及操作者只在库内记录，同一组字节跨版本可去重。 */
export function packTextures(files: SnapshotFile[], content: Record<string, Uint8Array>) {
  const manifest = strToU8(JSON.stringify({ recipe: RECIPE, files }) + '\n')
  return zipSync(
    { 'META-INF/allin-assets.json': manifest, ...content },
    { level: 0, mtime: new Date(1980, 0, 1) },
  )
}
