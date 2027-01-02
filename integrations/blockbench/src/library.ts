import {
  ApiError,
  createRequester,
  detectBlockbench,
  getDraft,
  putDraft,
  readDraftFile,
  sha256Hex,
  type MeResponse,
  type Repo,
  type Transport,
  type TreeResponse,
} from '@allin-assets/api-client'
import { bindTarget, choices, DraftQueue, type Choice } from './draft'
import { prepareProject } from './model'
import { connection } from './network'

const modelLimit = 32 * 1024 ** 2

export class Library {
  private queues = new Map<string, DraftQueue>()
  private constructor(
    readonly me: MeResponse,
    private link: ReturnType<typeof connection>,
  ) {}
  static async login(url: string, ca: string, email: string, password: string) {
    const link = connection(url, ca)
    try {
      const request = createRequester(link.send)
      await request('/auth/login', { method: 'POST', body: { email, password } })
      return new Library(await request<MeResponse>('/auth/me'), link)
    } catch (error) {
      link.close()
      throw error
    }
  }
  repos(org: string) {
    return createRequester(this.link.send)<{ items: Repo[] }>(
      '/orgs/' + encodeURIComponent(org) + '/repos',
    )
  }

  async load(org: string, repo: Repo) {
    const root = '/orgs/' + encodeURIComponent(org) + '/repos/' + encodeURIComponent(repo.slug)
    const key = this.me.user.id + ':' + repo.id
    const send = this.link.send
    const [tree, { draft }] = await Promise.all([
      createRequester(send)<TreeResponse>(root + '/tree'),
      getDraft(send, root + '/draft', key),
    ])
    const current = this.queues.get(key)
    // 同一基线的标签共用队列。外部更新不改变已打开工程的写入基线。
    const queue =
      current && !current.problem && (current.draft?.version ?? 0) === (draft?.version ?? 0)
        ? current
        : new DraftQueue(key, draft, (m, b) => putDraft(send, root + '/draft', m, [b]))
    this.queues.set(key, queue)
    return new Catalog(send, root, tree, queue)
  }
  async signOut() {
    for (const q of this.queues.values()) q.stop()
    this.queues.clear()
    this.link.cancel()
    try {
      await createRequester(this.link.send)('/auth/logout', { method: 'POST' })
    } finally {
      this.link.close()
    }
  }
}

export class Catalog {
  private initialBatch = crypto.randomUUID()
  private detected = new WeakSet<object>()
  constructor(
    private send: Transport,
    readonly root: string,
    readonly tree: TreeResponse,
    readonly queue: DraftQueue,
  ) {}
  get draft() {
    return this.queue.draft
  }
  get items() {
    return choices(this.tree.entries, this.draft, this.detected)
  }
  target(item: Choice, batch?: string) {
    const current = this.items.find((x) => x.path === item.path && x.batchId === item.batchId)
    if (!current) throw Error('列表已更新，请重新选择文件')
    return bindTarget(
      current,
      this.draft,
      batch || this.draft?.activeBatchId || this.draft?.batches[0]?.id || this.initialBatch,
    )
  }
  private async file(item: Choice) {
    if (item.row) {
      if (item.row.file.size > modelLimit) throw Error('模型超过 32 MiB，请使用手动回导')
      return readDraftFile(this.send, this.root + '/draft', item.row.file)
    }
    const entry = item.entry
    if (!entry || entry.size > modelLimit || !/^[a-f0-9]{64}$/.test(entry.sha256))
      throw Error('模型过大或来源信息无效')
    const res = await this.send(this.root + '/objects/' + entry.sha256)
    if (!res.ok) throw new ApiError(res.status, 'OBJECT', '无法读取文件')
    const data = await res.arrayBuffer()
    if (data.byteLength !== entry.size || (await sha256Hex(data)) !== entry.sha256)
      throw Error('原件校验失败，请重新打开')
    return new Blob([data])
  }
  async open(item: Choice) {
    const blob = await this.file(item)
    try {
      return prepareProject(JSON.parse(await blob.text()))
    } catch {
      throw Error('未识别为有效的 Blockbench 工程')
    }
  }
  // 旧修订可能没有格式索引。只在用户请求时读取候选 JSON，不依据扩展名打开。
  async detect(query: string, active: () => boolean) {
    const candidates: Choice[] = [
      ...this.tree.entries.map((entry) => ({ entry, path: entry.path })),
    ]
    for (const batch of this.draft?.batches ?? []) {
      for (const row of batch.rows) candidates.push({ row, path: row.path, batchId: batch.id })
    }
    for (const item of candidates) {
      if (!active()) return
      const source = item.row ?? item.entry!
      if (
        source.modelFormat ||
        this.detected.has(source) ||
        !item.path.toLowerCase().includes(query.toLowerCase()) ||
        !/[.]json$/i.test(item.path)
      )
        continue
      const size = item.row?.file.size ?? item.entry!.size
      if (size > 0 && size <= modelLimit && (await detectBlockbench(await this.file(item))))
        this.detected.add(source)
    }
  }
}
