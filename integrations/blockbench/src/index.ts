import { ApiError, type Repo } from '@allin-assets/api-client'
import { Catalog, Library } from './library'
import { Projects } from './projects'
import { style } from './style'

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (cls) node.className = cls
  return node
}
function label(text: string, control: HTMLElement) {
  const field = el('label', text)
  control.setAttribute('aria-label', text)
  field.append(control)
  return field
}
function input(type: string, value = '') {
  const node = el('input')
  node.type = type
  node.value = value
  node.autocomplete = 'off'
  return node
}
function button(text: string, click: () => void, primary = false) {
  const b = el('button', text, primary ? 'aa-primary' : '')
  b.type = 'button'
  b.onclick = click
  return b
}
function reason(e: unknown) {
  if (e instanceof ApiError) {
    if (e.status === 401) return '请检查登录信息或重新登录'
    if (e.status === 403 || e.status === 404) return '仓库不可访问，请检查账号权限'
    return '请求失败，状态码 ' + e.status
  }
  if (e instanceof Error && /^[\u4e00-\u9fff]/.test(e.message)) return e.message
  return '操作失败，请检查服务连接或模型格式'
}
class Browser {
  private login?: Library
  private catalog?: Catalog
  private org = ''
  private repo = ''
  private address = ''
  private certificate = ''
  private dialog?: Dialog
  private root = el('div', '', 'aa-ui')
  private message = el('div', '', 'aa-error')
  private status = el('div', '', 'aa-project')
  private generation = 0
  private opened = false
  private projects = new Projects(() => this.show())
  private css = Blockbench.addCSS(style)
  private openAction = new Action('allin_assets_open', {
    name: 'AllinAssets · 仓库模型',
    icon: 'cloud_queue',
    click: () => this.show(),
  })
  private saveAction = new Action('allin_assets_save', {
    name: 'AllinAssets · 立即暂存',
    icon: 'cloud_upload',
    condition: () => !!this.projects.current,
    click: () => void this.projects.save(),
  })
  constructor() {
    MenuBar.addAction(this.openAction, 'file.2')
    MenuBar.addAction(this.saveAction, 'file.3')
    this.projects.onStatus = () => this.renderStatus()
    this.message.setAttribute('role', 'alert')
    this.root.onkeydown = (e) => {
      if (e.key !== 'Escape') e.stopPropagation()
    }
  }
  private closed() {
    this.generation++
    this.opened = false
    this.root.replaceChildren()
    this.status.replaceChildren()
    this.message.textContent = ''
  }
  private hide() {
    if (this.opened) {
      this.dialog?.hide()
      this.closed()
    }
  }
  show() {
    if (this.opened) return
    this.opened = true
    this.dialog?.delete()
    this.dialog = new Dialog({
      id: 'allin_assets',
      title: 'AllinAssets · 仓库模型',
      width: 650,
      lines: [this.root],
      buttons: ['关闭'],
      confirmIndex: -1,
      cancelIndex: 0,
      onButton: () => this.closed(),
    })
    if (this.login) void this.browse(this.login)
    else this.signIn()
    this.dialog.show()
  }
  private signIn() {
    const form = el('form')
    const address = input('url', this.address)
    address.placeholder = 'https://'
    const email = input('email'),
      password = input('password')
    for (const field of [address, email, password]) field.required = true
    const ca = el('textarea')
    ca.value = this.certificate
    ca.placeholder = '-----BEGIN CERTIFICATE-----'
    const trust = el('details')
    trust.append(
      el('summary', '内网公共证书（可选）'),
      label('PEM 公共证书', ca),
      el('small', '仅粘贴管理员提供并已核对的公共证书。不要粘贴私钥。'),
    )
    const submit = el('button', '登录', 'aa-primary')
    submit.type = 'submit'
    const grid = el('div', '', 'aa-grid')
    grid.append(label('邮箱', email), label('密码', password))
    form.append(label('服务地址', address), grid, trust, this.message, submit)
    this.root.replaceChildren(
      el(
        'div',
        '使用个人账号登录。登录状态只保留在当前客户端，保存后仍需在工作台提交审批。',
        'aa-note',
      ),
      form,
    )
    form.onsubmit = async (e) => {
      e.preventDefault()
      if (submit.disabled) return
      const id = ++this.generation
      submit.disabled = true
      this.message.textContent = ''
      submit.textContent = '正在登录…'
      try {
        const user = await Library.login(
          address.value,
          ca.value,
          email.value.trim(),
          password.value,
        )
        if (this.generation !== id) {
          void user.signOut().catch(() => {})
          return
        }
        this.address = address.value
        this.certificate = ca.value
        this.login = user
        void this.browse(user)
      } catch (error) {
        if (id === this.generation) this.message.textContent = reason(error)
      } finally {
        password.value = ''
        submit.disabled = false
        submit.textContent = '登录'
      }
    }
  }
  private signOut() {
    if (
      this.projects.pending &&
      !confirm(
        '仍有修改未同步。退出将停止保存，未同步的工程会保留为本地标签。建议先另存副本。确认退出？',
      )
    )
      return
    this.generation++
    this.projects.detach()
    const user = this.login
    this.login = undefined
    this.org = ''
    this.repo = ''
    this.catalog = undefined
    this.message.textContent = ''
    this.signIn()
    void user
      ?.signOut()
      .catch(() => Blockbench.showQuickMessage('本机已退出，服务端会话未确认注销'))
  }
  private renderStatus() {
    this.status.replaceChildren()
    const current = this.projects.current
    if (!this.opened || !current) return
    const tools = el('div', '', 'aa-tools')
    tools.append(
      button('另存副本', () => {
        this.hide()
        this.projects.backup()
      }),
    )
    if (current.state !== 'conflict') {
      tools.append(
        button(
          current.state === 'failed' ? '重试同步' : '立即暂存',
          () => void this.projects.save(),
        ),
      )
    }
    this.status.append(
      el('b', current.target.row.path),
      el('div', this.projects.text(current)),
      tools,
    )
  }
  private async browse(user: Library) {
    const id = ++this.generation
    this.message.textContent = ''
    this.catalog = undefined
    const top = el('div', '', 'aa-line'),
      tools = el('div', '', 'aa-tools')
    tools.append(
      button('刷新仓库', () => void this.browse(user)),
      button('退出登录', () => this.signOut()),
    )
    top.append(el('b', user.me.user.displayName), tools)
    const grid = el('div', '', 'aa-grid')
    const org = el('select'),
      repo = el('select')
    const pane = el('div', '', 'aa-pane')
    for (const item of user.me.orgs) org.add(new Option(item.name, item.slug))
    if (user.me.orgs.some((o) => o.slug === this.org)) org.value = this.org
    grid.append(label('组织', org), label('仓库', repo))
    this.root.replaceChildren(top, this.status, grid, this.message, pane)
    this.renderStatus()
    org.onchange = () => {
      this.org = org.value
      this.repo = ''
      void this.browse(user)
    }
    if (!org.value) {
      pane.textContent = '当前账号尚未加入组织'
      return
    }
    this.org = org.value
    let items: Repo[]
    repo.disabled = true
    pane.textContent = '正在读取仓库…'
    try {
      items = (await user.repos(this.org)).items
    } catch (e) {
      if (id === this.generation) {
        pane.textContent = ''
        this.message.textContent = reason(e)
      }
      return
    }
    if (id !== this.generation) return
    if (!items.length) {
      pane.textContent = '此组织没有可访问的仓库'
      return
    }
    for (const r of items) repo.add(new Option(r.name, r.slug))
    repo.disabled = false
    if (items.some((r) => r.slug === this.repo)) repo.value = this.repo
    const load = async () => {
      const origin = ++this.generation
      const item = items.find((r) => r.slug === repo.value)!
      this.repo = item.slug
      this.message.textContent = ''
      pane.textContent = '正在读取模型和个人暂存…'
      try {
        const catalog = await user.load(this.org, item)
        if (origin !== this.generation) return
        this.catalog = catalog
        this.list(pane, catalog, origin)
      } catch (e) {
        if (origin === this.generation) {
          pane.textContent = ''
          this.message.textContent = reason(e)
        }
      }
    }
    repo.onchange = () => void load()
    await load()
  }
  private list(pane: HTMLElement, catalog: Catalog, id: number) {
    const q = input('search')
    q.placeholder = '按路径搜索模型'
    const batches = el('select')
    for (const b of catalog.draft?.batches ?? []) batches.add(new Option(b.name, b.id))
    if (catalog.draft?.activeBatchId) batches.value = catalog.draft.activeBatchId
    if (!batches.length) batches.add(new Option('Blockbench（首次保存时创建）', ''))
    const grid = el('div', '', 'aa-grid')
    grid.append(label('搜索模型', q), label('主线文件暂存到', batches))
    const list = el('div', '', 'aa-items')
    const total = el('small')
    const line = el('div', '', 'aa-line')
    const scan = button('检测未标记 JSON', async () => {
      scan.disabled = true
      scan.textContent = '扫描中…'
      try {
        await catalog.detect(q.value, () => id === this.generation)
        if (id === this.generation) render()
      } catch (error) {
        if (id === this.generation) this.message.textContent = reason(error)
      } finally {
        scan.disabled = false
        scan.textContent = '检测未标记 JSON'
      }
    })
    line.append(total, scan)
    let opening = false
    const render = () => {
      list.replaceChildren()
      const items = catalog.items.filter((x) =>
        x.path.toLowerCase().includes(q.value.trim().toLowerCase()),
      )
      total.textContent = items.length + ' 个模型 · 优先显示个人暂存'
      if (!items.length) list.append(el('small', '没有匹配的模型。旧修订可点「检测未标记 JSON」。'))
      for (const item of items) {
        const open = button('', async () => {
          if (opening || this.catalog !== catalog) return
          opening = true
          open.disabled = true
          this.message.textContent = ''
          const batch = batches.value
          try {
            const model = await catalog.open(item)
            if (id !== this.generation) return
            this.projects.open(catalog, item, batch, model)
            this.hide()
          } catch (e) {
            if (id === this.generation) this.message.textContent = reason(e)
          } finally {
            opening = false
            open.disabled = false
          }
        })
        open.append(
          el('span', item.path),
          el('small', item.row ? '暂存 · ' + item.batchName : '主线 r' + catalog.tree.revision),
        )
        list.append(open)
      }
    }
    q.oninput = render
    pane.replaceChildren(
      grid,
      line,
      list,
      el('small', '点击打开。编辑仅同步到个人暂存，原路径和扩展名保持不变。'),
    )
    render()
  }
  destroy() {
    this.hide()
    this.dialog?.delete()
    this.projects.destroy()
    this.css.delete()
    this.openAction.delete()
    this.saveAction.delete()
    void this.login?.signOut().catch(() => {})
    this.login = undefined
    this.catalog = undefined
  }
}

let instance: Browser | undefined
BBPlugin.register('allin_assets', {
  title: 'AllinAssets',
  author: 'AllinMC',
  icon: 'cloud_queue',
  version: '0.1.0',
  variant: 'desktop',
  min_version: '5.2.0',
  description: '登录 AllinAssets，直接打开仓库模型，自动保存至个人暂存区。',
  onload() {
    instance?.destroy()
    instance = new Browser()
  },
  onunload() {
    instance?.destroy()
    instance = undefined
  },
})
