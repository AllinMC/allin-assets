import {
  publishReleaseSchema,
  releaseLockText,
  releaseSchema,
  releaseVersionSchema,
  slugSchema,
} from '@allin-assets/protocol'
import type { CliContext } from '../context'
import { CliError } from '../errors'
import { ApiClient } from '../http'

export async function releaseCommand(args: string[], ctx: CliContext): Promise<number> {
  const [command, target, version, revision] = args
  const parts = target?.split('/') ?? []
  if (parts.length !== 2 || !parts.every((s) => slugSchema.safeParse(s).success))
    throw new CliError('请指定 <组织>/<仓库>')
  const endpoint = '/api/v1/orgs/' + parts[0] + '/repos/' + parts[1] + '/releases'
  const api = new ApiClient(ctx)
  if (command === 'publish') {
    const body = publishReleaseSchema.safeParse({ version, revision: Number(revision) })
    if (!body.success || args.length !== 4)
      throw new CliError('用法：aa release publish <组织>/<仓库> <版本> <修订号>')
    const result = await api.request<{ release: unknown }>(endpoint, {
      method: 'POST',
      body: body.data,
    })
    const item = releaseSchema.parse(result.release)
    ctx.stdout('已发行 ' + item.version + ' · r' + item.revision + ' · ' + item.files + ' 个文件')
    return 0
  }
  if (command !== 'list' && command !== 'lock')
    throw new CliError('可用命令：release list / publish / lock')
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
