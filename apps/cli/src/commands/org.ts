import type { CliContext } from '../context'
import { CliError } from '../errors'
import { ApiClient } from '../http'

/** aa org list | aa org create <slug> <name> */
export async function orgCommand(args: string[], ctx: CliContext): Promise<number> {
  const [sub, ...rest] = args
  const api = new ApiClient(ctx)

  if (sub === undefined || sub === 'list') {
    const data = await api.request<{ items: { slug: string; name: string; role: string }[] }>(
      '/api/v1/orgs',
    )
    if (data.items.length === 0) {
      ctx.stdout('（没有组织）')
      return 0
    }
    for (const item of data.items) ctx.stdout(`${item.slug}\t${item.name}\t${item.role}`)
    return 0
  }

  if (sub === 'create') {
    const slug = rest[0]
    const name = rest.slice(1).join(' ')
    if (!slug || !name) throw new CliError('用法：aa org create <slug> <name>')
    const data = await api.request<{ org: { slug: string; name: string } }>('/api/v1/orgs', {
      method: 'POST',
      body: { slug, name },
    })
    ctx.stdout(`已创建组织 ${data.org.slug}（${data.org.name}）`)
    return 0
  }

  throw new CliError(`未知子命令：aa org ${sub}`)
}
