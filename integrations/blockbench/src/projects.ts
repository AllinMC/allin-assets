import type { Catalog } from './library'
import type { Choice, DraftQueue, State, Target } from './draft'
import { prepareProject } from './model'

type Binding = {
  project: BBProject
  catalog: Catalog
  target: Target
  queue: DraftQueue
  state: State
  reason?: string
}
const names: Record<State, string> = {
  waiting: '待同步',
  saving: '同步中…',
  synced: '已同步',
  failed: '未同步',
  conflict: '版本冲突',
}

export function currentProject(): BBProject | undefined {
  return Project || undefined
}

export class Projects {
  private bindings = new Map<BBProject, Binding>()
  private badge = document.createElement('button')
  private listeners = new Map<string, (data: { project: BBProject }) => void>()
  onStatus = () => {}

  constructor(open: () => void) {
    this.badge.id = 'allin-assets-sync'
    this.badge.onclick = open
    document.querySelector('#status_bar')?.prepend(this.badge)
    for (const name of ['finished_edit', 'undo', 'redo']) this.listen(name, () => this.capture())
    this.listen('select_project', () => this.render())
    this.listen('select_no_project', () => this.render())
    this.listen('close_project', (data) => {
      this.bindings.delete(data.project)
      this.render()
    })
    this.render()
  }
  private listen(name: string, cb: (data: { project: BBProject }) => void) {
    Blockbench.on(name, cb)
    this.listeners.set(name, cb)
  }
  get current() {
    const project = currentProject()
    return project ? this.bindings.get(project) : undefined
  }
  get pending() {
    return [...this.bindings.values()].some((b) => b.state !== 'synced')
  }
  text(b: Binding) {
    return b.reason ?? names[b.state]
  }

  private render() {
    const b = this.current
    this.badge.hidden = !b
    this.badge.style.display = b ? 'inline-flex' : 'none'
    this.badge.textContent = b ? 'AllinAssets · ' + names[b.state] : ''
    this.badge.title = b ? b.target.row.path + ' · ' + this.text(b) : ''
    this.badge.dataset.state = b?.state ?? ''
    this.onStatus()
  }
  private mark(binding: Binding, state: State, reason?: string) {
    const p = binding.project
    if (this.bindings.get(p) !== binding) return
    const previous = binding.state
    binding.state = state
    binding.reason = reason
    if (!p.save_path || state !== 'synced') p.saved = state === 'synced'
    if (reason && state !== previous) Blockbench.showQuickMessage('AllinAssets · ' + reason, 4500)
    this.render()
  }
  open(catalog: Catalog, item: Choice, batch: string | undefined, model: unknown) {
    const target = catalog.target(item, batch)
    for (const binding of this.bindings.values()) {
      if (
        binding.queue === catalog.queue &&
        binding.target.batchId === target.batchId &&
        binding.target.row.path === target.row.path
      ) {
        binding.project.select()
        Blockbench.showQuickMessage('已切换到打开的工程')
        return
      }
    }
    const name = target.row.path
      .split('/')
      .pop()!
      .replace(/\.(json|bbmodel)$/i, '')
    const previous = currentProject()
    Codecs.project.load(model, { path: name + '.bbmodel', no_file: true })
    const project = currentProject()
    if (!project || project === previous) throw Error('未能创建工程，请检查当前标签是否已锁定')
    // 服务器路径是仓库标识，不应注册为本地文件或最近项目。
    project.save_path = ''
    const binding: Binding = { project, catalog, target, queue: catalog.queue, state: 'synced' }
    this.bindings.set(project, binding)
    this.mark(binding, 'synced')
    Blockbench.showQuickMessage('已打开，修改将自动保存到个人暂存区')
  }
  private serialize() {
    const data = Codecs.project.compile({
      raw: true,
      bitmaps: true,
      absolute_paths: false,
      reference_images: false,
    })
    return JSON.stringify(prepareProject(data))
  }
  capture() {
    const b = this.current
    if (!b) return
    try {
      // 在编辑事件内获取当前标签的快照，异步写入不再访问全局 Project。
      const file = new Blob([this.serialize()], { type: 'application/json' })
      if (file.size > 32 * 1024 ** 2) throw Error('模型过大')
      b.queue.change(b.target, file, (status, reason) => this.mark(b, status, reason))
    } catch {
      this.mark(b, 'failed', '无法导出或超过 32 MiB，请先另存本地副本')
    }
  }
  async save() {
    const b = this.current
    if (!b) return
    if (b.queue.problem) await b.queue.retry()
    else {
      this.capture()
      await b.queue.flush()
    }
  }
  backup() {
    const b = this.current
    if (!b) return
    try {
      Blockbench.export({
        type: 'Blockbench Model',
        extensions: ['bbmodel'],
        name: 'model-copy',
        savetype: 'text',
        content: this.serialize(),
      })
    } catch {
      Blockbench.showQuickMessage('请使用 Blockbench 的文件菜单另存为')
    }
  }
  detach() {
    this.bindings.forEach((b) => {
      if (b.state !== 'synced') b.project.saved = false
      b.queue.stop()
    })
    this.bindings.clear()
    this.render()
  }
  destroy() {
    this.detach()
    this.listeners.forEach((cb, name) => Blockbench.removeListener(name, cb))
    this.badge.remove()
  }
}
