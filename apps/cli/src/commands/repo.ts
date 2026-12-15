import type { CliContext } from '../context'
import { CliError } from '../errors'
import { ApiClient } from '../http'

/** aa repo list <org> | aa repo create <org> <slug> <name> */
export async function repoCommand(args: string[], ctx: CliContext): Promise<number> {
  const [sub, ...rest] = args
  const api = new ApiClient(ctx)

  if (sub === 'list') {
    const org = rest[0]
    if (!org) throw new CliError('用法：aa repo list <org>')
    const data = await api.request<{
      items: { slug: string; name: string; latestRevision: number }[]
    }>(`/api/v1/orgs/${org}/repos`)
    if (data.items.length === 0) {
      ctx.stdout('（没有仓库）')
      return 0
    }
    for (const item of data.items) {
      ctx.stdout(`${item.slug}\t${item.name}\tr${item.latestRevision}`)
    }
    return 0
  }

  if (sub === 'create') {
    const org = rest[0]
    const slug = rest[1]
    const name = rest.slice(2).join(' ')
    if (!org || !slug || !name) throw new CliError('用法：aa repo create <org> <slug> <name>')
    const data = await api.request<{ repo: { slug: string } }>(`/api/v1/orgs/${org}/repos`, {
      method: 'POST',
      body: { slug, name },
    })
    ctx.stdout(`已创建仓库 ${org}/${data.repo.slug}`)
    return 0
  }

  throw new CliError(`未知子命令：aa repo ${sub}`)
}
