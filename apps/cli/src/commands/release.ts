import {
  publishReleaseSchema,
  multiReleaseLockText,
  releaseLockText,
  releaseSchema,
  releaseVersionSchema,
  slugSchema,
} from '@allin-assets/protocol'
import { resolve } from 'node:path'
import type { CliContext } from '../context'
import { CliError } from '../errors'
import { ApiClient } from '../http'

export async function releaseCommand(args: string[], ctx: CliContext): Promise<number> {
  const [command, target, version, revision] = args
  if (command === 'lock-many') {
    if (!target) throw new CliError('请指定 组织/仓库@版本，可用空格分隔多个仓库')
    const api = new ApiClient(ctx)
    const releases = []
    for (const spec of args.slice(1)) {
      const match = /^([^/]+)\/([^@]+)@(.+)$/.exec(spec)
      if (
        !match ||
        !slugSchema.safeParse(match[1]).success ||
        !slugSchema.safeParse(match[2]).success ||
        !releaseVersionSchema.safeParse(match[3]).success
      )
        throw new CliError('无效的仓库或版本：' + spec)
      const res = await api.request<{ items: unknown[] }>(
        '/api/v1/orgs/' + match[1] + '/repos/' + match[2] + '/releases',
      )
      const item = releaseSchema
        .array()
        .parse(res.items)
        .find((r) => r.version === match[3])
      if (!item) throw new CliError('找不到发行版本：' + spec)
      releases.push(item)
    }
    ctx.stdout(multiReleaseLockText(releases).trimEnd())
    return 0
  }
  const parts = target?.split('/') ?? []
  if (parts.length !== 2 || !parts.every((s) => slugSchema.safeParse(s).success))
    throw new CliError('请指定 <组织>/<仓库>')
  const endpoint = '/api/v1/orgs/' + parts[0] + '/repos/' + parts[1] + '/releases'
  const api = new ApiClient(ctx)
  if (command === 'publish') {
    let rules: unknown
    if (args[4] === '--rules' && args[5]) {
      try {
        rules = await Bun.file(resolve(ctx.cwd, args[5])).json()
      } catch {
        throw new CliError('无法读取打包规则 JSON 文件')
      }
    }
    const body = publishReleaseSchema.safeParse({
      version,
      revision: Number(revision),
      ...(rules !== undefined ? { rules } : {}),
    })
    if (!body.success || !(args.length === 4 || (args.length === 6 && rules !== undefined)))
      throw new CliError(
        '用法：aa release publish <组织>/<仓库> <版本> <修订号> [--rules rules.json]',
      )
    const result = await api.request<{ release: unknown }>(endpoint, {
      method: 'POST',
      body: body.data,
    })
    const item = releaseSchema.parse(result.release)
    ctx.stdout('已发行 ' + item.version + ' · r' + item.revision + ' · ' + item.files + ' 个文件')
    return 0
  }
  if (command !== 'list' && command !== 'lock')
    throw new CliError('可用命令：release list / publish / lock / lock-many')
  if (command === 'lock' && (!releaseVersionSchema.safeParse(version).success || args.length !== 3))
    throw new CliError('请指定正式版本号')
  const result = await api.request<{ items: unknown[] }>(endpoint)
  const items = releaseSchema.array().parse(result.items)
  if (command === 'list') {
    for (const item of items)
      ctx.stdout([item.version, 'r' + item.revision, item.files, item.sha256].join('\t'))
    return 0
  }
  const selected = items.find((item) => item.version === version)
  if (!selected) throw new CliError('指定的发行版本不存在')
  ctx.stdout(releaseLockText(selected).trimEnd())
  return 0
}
