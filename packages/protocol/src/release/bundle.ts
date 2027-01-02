import { z } from 'zod'
import { InvalidRelease, selectTextures, type SnapshotFile } from './textures'

export const BUNDLE = 'resource-bundle-v1'
export const bundleRuleSchema = z
  .object({
    from: z.string().max(512),
    to: z.string().max(512),
    include: z.array(z.string().min(1).max(256)).min(1).max(64),
    exclude: z.array(z.string().min(1).max(256)).max(64).default([]),
  })
  .strict()
export const bundleRulesSchema = z.array(bundleRuleSchema).min(1).max(32)
export type BundleRule = z.infer<typeof bundleRuleSchema>
export type PlannedFile = SnapshotFile & { source: string }

function validate(path: string, pattern = false) {
  if (
    path.length > 1024 ||
    /[\p{Cc}\\:"<>|]/u.test(path) ||
    path
      .split('/')
      .some(
        (s) =>
          !s ||
          s === '.' ||
          s === '..' ||
          s.endsWith('.') ||
          s.endsWith(' ') ||
          (pattern ? s.includes('**') && s !== '**' : /[*?]/.test(s)),
      )
  )
    throw new InvalidRelease('无效相对路径或匹配规则：' + path)
}

// 单段通配符采用双指针匹配，不把用户输入当正则表达式。
function segment(pattern: string, value: string) {
  let i = 0,
    j = 0,
    star = -1,
    retry = 0
  while (j < value.length) {
    if (pattern[i] === '*') {
      star = i++
      retry = j
    } else if (pattern[i] === '?' || pattern[i] === value[j]) {
      i++
      j++
    } else if (star !== -1) {
      i = star + 1
      j = ++retry
    } else return false
  }
  while (pattern[i] === '*') i++
  return i === pattern.length
}
function matcher(pattern: string) {
  validate(pattern, true)
  const parts = pattern.split('/')
  return (path: string[]) => {
    let i = 0,
      j = 0,
      star = -1,
      retry = 0
    while (j < path.length) {
      if (parts[i] === '**') {
        star = i++
        retry = j
      } else if (i < parts.length && segment(parts[i]!, path[j]!)) {
        i++
        j++
      } else if (star !== -1) {
        i = star + 1
        j = ++retry
      } else return false
    }
    while (parts[i] === '**') i++
    return i === parts.length
  }
}

export function planRelease(entries: SnapshotFile[], rules?: BundleRule[]): PlannedFile[] {
  if (!rules) return selectTextures(entries).map((file) => ({ ...file, source: file.path }))
  const parsed = bundleRulesSchema.safeParse(rules)
  if (!parsed.success) throw new InvalidRelease('请填写 1 至 32 条规则，每条至少一个包含条件')
  const files: PlannedFile[] = []
  const used = new Set<string>()
  let total = 0
  for (const [idx, rule] of parsed.data.entries()) {
    if (rule.from) validate(rule.from)
    if (rule.to) validate(rule.to)
    const prefix = rule.from ? rule.from + '/' : ''
    const include = rule.include.map(matcher)
    const exclude = rule.exclude.map(matcher)
    const start = files.length
    for (const { path: source, sha256, size } of entries) {
      if (!source.startsWith(prefix)) continue
      const relative = source.slice(prefix.length)
      const parts = relative.split('/')
      if (!include.some((test) => test(parts)) || exclude.some((test) => test(parts))) continue
      const path = rule.to ? rule.to + '/' + relative : relative
      validate(source)
      validate(path)
      const key = path.normalize('NFC').toLowerCase()
      if (/^(meta-inf|web-inf)(\/|$)|\.class$/.test(key))
        throw new InvalidRelease('保留的归档路径：' + path)
      if (used.has(key)) throw new InvalidRelease('重复的输出路径：' + path)
      used.add(key)
      total += size
      if (files.length >= 32768 || total > 1024 ** 3)
        throw new InvalidRelease('每个通用包最多 32768 个文件，合计 1 GiB')
      files.push({ source, path, sha256, size })
    }
    if (start === files.length)
      throw new InvalidRelease('规则 ' + (idx + 1) + ' 没有匹配任何文件，请检查来源目录和过滤条件')
  }
  for (const key of used) {
    for (let i = key.indexOf('/'); i !== -1; i = key.indexOf('/', i + 1)) {
      if (used.has(key.slice(0, i))) throw new InvalidRelease('文件与目录重名：' + key)
    }
  }
  return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
}
