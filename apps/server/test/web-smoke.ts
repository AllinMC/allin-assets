/** bun run test:web 使用临时 SQLite、独立本地对象目录和生产构建，绝不连接外部服务。 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium, type Page } from 'playwright-core'
import { zipSync } from 'fflate'
import { createApp } from '../src/interfaces/http/app'
import { patchPlatformSettings } from '../src/application/settings/settings'
import { makeTestApp, postJson, signupAndLogin } from './helpers'

const { db, sqlite, storage, storageRoot } = makeTestApp()
const app = createApp(db, { storage, webRoot: resolve(import.meta.dir, '../../app/dist') })
const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: app.fetch })
const base = 'http://127.0.0.1:' + server.port
const project = '/team/textures'
const errors: string[] = []
const password = crypto.randomUUID()
async function login(page: Page, email: string, route: string) {
  page.setDefaultTimeout(12000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(base + project + route)
  await page.locator('#login-email').fill(email)
  await page.locator('#login-password').fill(password)
  await page.getByRole('button', { name: '登录', exact: true }).click()
  await page.waitForURL(base + project + route)
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
// 检查真实布局边界，不能只断言弹窗已经挂载。动画和自适应宽度需要在最终布局中同时生效。
async function assertModal(page: Page, fullScreen = false) {
  const content = page.locator('[data-slot="dialog-content"]')
  await content.waitFor()
  const box = await content.evaluate(async (el) => {
    const initial = el.getBoundingClientRect()
    const inside =
      initial.top >= -1 &&
      initial.left >= -1 &&
      initial.right <= innerWidth + 1 &&
      initial.bottom <= innerHeight + 1
    await Promise.allSettled(el.getAnimations().map((animation) => animation.finished))
    const r = el.getBoundingClientRect()
    return {
      inside,
      left: r.left,
      top: r.top,
      right: window.innerWidth - r.right,
      bottom: window.innerHeight - r.bottom,
      overflow: el.scrollWidth - el.clientWidth,
      canReachBottom:
        el.scrollHeight <= el.clientHeight + 1 ||
        ['auto', 'scroll'].includes(getComputedStyle(el).overflowY),
    }
  })
  assert.ok(box.inside, '弹窗动画或缩放期间越界')
  const edges = [box.left, box.top, box.right, box.bottom]
  assert.ok(
    edges.every((v) => v >= -1),
    '弹窗越出视口',
  )
  assert.ok(
    Math.abs(box.left - box.right) <= 2 && Math.abs(box.top - box.bottom) <= 2,
    '弹窗未居中',
  )
  assert.ok(box.overflow <= 1 && box.canReachBottom, '弹窗出现横向溢出或底部裁剪')
  if (fullScreen)
    assert.ok(
      edges.every((v) => Math.abs(v) <= 1),
      '文件预览未覆盖视口',
    )
  return box
}

async function checkSearch(page: Page) {
  const search = page.getByRole('combobox', { name: '全局搜索' })
  const initial = page.viewportSize()!
  const rail = await page.locator('.ds-rail').elementHandle()
  const close = async () => {
    await page.keyboard.press('Escape')
    await page.locator('.ide-search-dialog').waitFor({ state: 'detached' })
  }
  await page.keyboard.press('Control+k')
  await search.waitFor()
  const desktop = await assertModal(page)
  assert.ok(await search.evaluate((el) => document.activeElement === el))
  await search.fill('no-result-'.repeat(45))
  await page.locator('.ide-search-empty').waitFor()
  assert.deepEqual(await assertModal(page), desktop)
  for (const [width, height] of [
    [390, 700],
    [320, 480],
    [780, 330],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height })
    await assertModal(page)
  }
  await close()
  await page.setViewportSize(initial)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.keyboard.press('Shift')
  await page.keyboard.press('Shift')
  await search.waitFor()
  await assertModal(page)
  await page.locator('.ide-search-tabs').getByRole('tab', { name: '文件', exact: true }).click()
  await search.fill('project.json')
  await page.locator('.ide-search-item').first().waitFor()
  await search.press('ArrowDown')
  assert.equal(await page.locator('.ide-search-item[aria-selected=true]').count(), 1)
  await button(page, '关闭搜索').click()
  await page.locator('.ide-search-dialog').waitFor({ state: 'detached' })
  assert.ok(await rail!.evaluate((el) => el.isConnected), '搜索跨越窄屏断点后重建了侧栏')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  console.log('全局搜索居中、长输入、窄屏、减少动画、键盘与关闭通过')
}

async function exported(page: Page, name: string) {
  const [download] = await Promise.all([page.waitForEvent('download'), button(page, name).click()])
  assert.equal(download.suggestedFilename(), name)
  return Bun.file(await download.path()).text()
}

try {
  patchPlatformSettings(db, { registrationEnabled: true })
  const cookie = await signupAndLogin(app, 'owner@example.com', password)
  await signupAndLogin(app, 'artist@example.com', password)
  for (const [path, body] of [
    ['', { slug: 'team', name: '测试组织' }],
    ['/team/members', { email: 'artist@example.com', role: 'artist' }],
    ['/team/repos', { slug: 'textures', name: '测试贴图' }],
    ['/team/repos', { slug: 'parts', name: '测试组件' }],
  ] as const)
    assert.ok((await postJson(app, '/api/v1/orgs' + path, body, { cookie })).ok)
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
  try {
    const artistContext = await browser.newContext()
    const artist = await artistContext.newPage()
    await login(artist, 'artist@example.com', '/staging')
    const rig = {
      meta: { format_version: '5.0', model_format: 'free' },
      elements: [{ type: 'cube', uuid: 'part', from: [0, 0, 0], to: [4, 8, 4] }],
      groups: [{ name: 'body', uuid: 'bone', origin: [2, 0, 2] }],
      outliner: [{ uuid: 'bone', children: ['part'] }],
      animations: [
        { name: 'pose', length: 0 },
        { name: 'walk', length: 1 },
      ],
    }
    const bytes = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    )
    // 损坏包不得留下部分文件或把错误内容当成新的有效对象。
    const invalid = zipSync({ 'first.txt': bytes, 'damaged.txt': bytes }, { level: 0 })
    invalid[30 + 'first.txt'.length + bytes.length + 30 + 'damaged.txt'.length] = 0
    await artist.locator('.staging-subbar input[accept*="zip"]').setInputFiles({
      name: 'broken.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(invalid),
    })
    await artist
      .getByText(/ZIP 解压失败.*broken.zip/)
      .first()
      .waitFor()
    assert.equal(await artist.locator('.staging-file-card').count(), 0)
    await artist.locator('.staging-subbar input[accept*="zip"]').setInputFiles({
      name: 'sample.zip',
      mimeType: 'application/zip',
      buffer: Buffer.from(
        zipSync({
          'assets/test/textures/item.png': bytes,
          'project.json': new TextEncoder().encode(JSON.stringify(rig)),
          'config.json': new TextEncoder().encode('{"elements":[],"animations":{}}'),
          'draft.bbmodel': new TextEncoder().encode('{"elements":"invalid"}'),
        }),
      ),
    })
    await artist.locator('.staging-file-card[title^="draft.bbmodel"]').click()
    await artist.getByText('无法解析 bbmodel', { exact: false }).waitFor()
    await button(artist, '提交审批').click()
    await assertModal(artist)
    await artist.keyboard.press('Control+k')
    assert.equal(await artist.locator('.ide-search-dialog').count(), 0)
    await artist.setViewportSize({ width: 780, height: 330 })
    await assertModal(artist)
    await artist.setViewportSize({ width: 1280, height: 720 })
    await artist.locator('#staging-submit-title').fill('原稿和运行贴图')
    await artist.locator('#staging-submit-desc').fill('草稿说明')
    await artist.locator('[role=dialog] [data-status=ready]').waitFor()
    await artist.reload()
    await artist.locator('.staging-file-card[title^="draft.bbmodel"]').click()
    await artist.getByText('无法解析 bbmodel', { exact: false }).waitFor()
    await button(artist, '提交审批').click()
    assert.equal(await artist.locator('#staging-submit-title').inputValue(), '原稿和运行贴图')
    assert.equal(await artist.locator('#staging-submit-desc').inputValue(), '草稿说明')
    await button(artist, '提交当前修改列表').click()
    await artist.locator('#staging-submit-title').waitFor({ state: 'hidden' })
    await artist.locator('.staging-statusbar [data-status=ready]').waitFor()
    await artist.reload()
    await artist
      .getByText(/0 项待提交/)
      .first()
      .waitFor()
    console.log('美术账号登录、深链、ZIP 文件与说明刷新保留、异常预览和提交后清理通过')
    const lead = await browser.newPage()
    await login(lead, 'owner@example.com', '')
    await lead.locator('[aria-label="去评审 原稿和运行贴图"]').click()
    await button(lead, '通过').click()
    await assertModal(lead)
    await button(lead, '确认通过').click()
    await button(lead, '合并到主线').click()
    await lead.getByRole('link', { name: '资源发行' }).click()
    await button(lead, '新建发行').click()
    await lead
      .getByRole('dialog')
      .getByText(/1 个文件/)
      .waitFor()
    await assertModal(lead)
    await button(lead, '确认发行').click()
    await button(lead, '接入 Gradle').click()
    const lock = await exported(lead, 'allin-assets.properties')
    assert.match(lock, /version=1\.0\.0\nrevision=1\n/)
    assert.doesNotMatch(lock, /aar_|https?:/)
    const script = await exported(lead, 'allin-assets.gradle')
    assert.equal(
      script,
      await Bun.file(resolve(import.meta.dir, '../../app/src/lib/allin-assets.gradle')).text(),
    )
    await button(lead, '管理构建密钥').click()
    await assertModal(lead)
    await lead.locator('#token-name').fill('CI')
    const [res] = await Promise.all([
      lead.waitForResponse(
        (r) => r.url().endsWith('/build-tokens') && r.request().method() === 'POST',
      ),
      button(lead, '创建密钥').click(),
    ])
    const { token } = await res.json()
    await button(lead, '已保存密钥').waitFor()
    assert.ok(token.startsWith('aar_') && !(await lead.content()).includes(token))
    const api = '/api/v1/orgs/team/repos/textures'
    const {
      items: [release],
    } = await (await app.request(api + '/releases', { headers: { cookie } })).json()
    const get = () =>
      fetch(base + release.downloadPath, { headers: { authorization: 'Bearer ' + token } })
    const zip = await get()
    assert.equal(zip.status, 200)
    assert.ok(
      lock.includes(
        'sha256=' +
          createHash('sha256')
            .update(await zip.bytes())
            .digest('hex'),
      ),
    )
    await button(lead, '已保存密钥').click()
    await button(lead, '刷新记录').click()
    await lead.getByText(/最近请求 1.0.0/).waitFor()
    await button(lead, '撤销 CI').click()
    await button(lead, '确认撤销').click()
    await button(lead, '撤销 CI').waitFor({ state: 'hidden' })
    assert.equal((await get()).status, 404)
    console.log('审核、合并、发行、下载脚本和锁、只读密钥下载与撤销通过')
    await lead.keyboard.press('Escape')
    await lead.getByRole('dialog').waitFor({ state: 'hidden' })
    await button(lead, '新建发行').click()
    await button(lead, '自定义资源').click()
    await lead.locator('#rule-0-from').fill('assets/test')
    await lead.locator('#rule-0-to').fill('export')
    await lead.locator('#rule-0-include').fill('**/*.png')
    await lead.setViewportSize({ width: 390, height: 844 })
    await lead.locator('#rule-0-to').waitFor()
    assert.equal(await lead.locator('#rule-0-to').inputValue(), 'export')
    await lead.setViewportSize({ width: 1280, height: 820 })
    await button(lead, '添加规则').click()
    await lead.locator('#rule-1-from').fill('assets/test')
    await lead.locator('#rule-1-to').fill('export')
    await lead.getByText(/重复的输出路径/).waitFor()
    assert.ok(await button(lead, '确认发行').isDisabled())
    await button(lead, '删除规则 2').click()
    await button(lead, '确认发行').click()
    await lead.getByText(/自定义资源 · 1 条规则/).waitFor()
    await button(lead, '接入 Gradle').click()
    assert.match(await exported(lead, 'allin-assets.properties'), /recipe=resource-bundle-v1/)
    await artist.goto(base + '/team')
    const rail = await artist.locator('.ds-rail').elementHandle()
    const filter = artist.getByLabel('筛选仓库', { exact: true })
    await filter.fill('测试')
    const searchInput = await filter.elementHandle()
    const documents: string[] = []
    const trees: string[] = []
    artist.on('request', (r) => {
      if (r.resourceType() === 'document') documents.push(r.url())
      if (r.url().includes('/textures/tree?rev=1')) trees.push(r.url())
    })
    for (const slug of ['textures', 'parts', 'textures']) {
      await artist.locator('.gh-drawer-repo-main[href="/team/' + slug + '"]').click()
      await artist
        .locator('.gh-drawer-repo-main[aria-current=page][href="/team/' + slug + '"]')
        .waitFor()
      await artist.locator('.dp-repo-head .wb-page-tools').waitFor()
      assert.equal(await artist.locator('.wb-center > .wb-head').count(), 0)
      assert.equal(await artist.locator('.dp-repo-head .repo-crumb-switch').count(), 1)
      assert.equal(await filter.inputValue(), '测试')
      assert.ok(await searchInput!.evaluate((el) => el.isConnected))
    }
    await artist.locator('.gh-drawer-list-head a').click()
    await artist.locator('.gh-repo-row').first().waitFor()
    await artist.locator('.gh-drawer-repo-work[href*="/team/textures/"]').click()
    await artist.locator('.ws-topbar').waitFor()
    await checkSearch(artist)
    const titleBar = artist.locator('.wb-center > .wb-head')
    const inlineTools = artist.locator('.ws-header-row .wb-page-tools')
    await inlineTools.waitFor()
    assert.equal(await titleBar.count(), 0)
    assert.equal(await artist.locator('.ws-dir-tabs-bar').count(), 0)
    await button(artist, '更多文件操作').click()
    await artist.getByRole('menuitem', { name: '新建目录页签', exact: true }).click()
    await artist.locator('.ws-dir-tab').nth(1).waitFor()
    await button(artist, '同时显示两个目录').click()
    await artist.locator('.ws-dir-pane').nth(1).waitFor()
    await button(artist, '退出双目录视图').click()
    await artist.locator('.ws-dir-tab-close').last().click()
    await artist.locator('.ws-dir-tabs-bar').waitFor({ state: 'detached' })
    await artist.locator('.ide-file-name[title="project.json"]').dblclick()
    await artist.locator('.studio-editor canvas[aria-label="BBModel 三维视图"]').waitFor()
    await titleBar.waitFor()
    assert.equal(await inlineTools.count(), 0)
    assert.equal(await titleBar.locator('[role=tab]').count(), 2)
    const [projectFile] = await Promise.all([
      artist.waitForEvent('download'),
      button(artist, '导出 .bbmodel').click(),
    ])
    assert.equal(projectFile.suggestedFilename(), 'project.bbmodel')
    const exportedModel = await Bun.file(await projectFile.path()).json()
    assert.equal(exportedModel.groups[0].name, 'body')
    await artist.locator('.wb-center [data-tab="main"] [role=tab]').click()
    await titleBar.locator('.wb-close').click()
    await inlineTools.waitFor()
    assert.equal(await titleBar.count(), 0)
    console.log('单页仓库栏、目录页签、分屏、文档打开和关闭后布局工具归位通过')
    const workspace = (name: string) =>
      artist
        .locator('.ws-root')
        .filter({ has: button(artist, '切换仓库').filter({ hasText: name }) })
    const textures = workspace('测试贴图')
    const parts = workspace('测试组件')
    await textures.locator('.ws-search input').fill('project')
    await textures.locator('.ide-file-name[title="project.json"]').waitFor()
    assert.equal(await textures.locator('.ws-search input').inputValue(), 'project')
    await button(artist, '切换仓库').click()
    await artist.getByRole('menuitem', { name: /测试组件/ }).click()
    await artist.waitForURL(base + '/team/parts/assets')
    // 路由可以先更新 URL。必须等目标仓库挂载后再读取控件，避免命中前一个仓库。
    await parts.locator('.ws-topbar').waitFor()
    assert.equal(await parts.locator('.ws-search input').inputValue(), '')
    await button(artist, '切换仓库').click()
    await artist.getByRole('menuitem', { name: /测试贴图/ }).click()
    await artist.waitForURL(/textures\/assets.*file=project.json/)
    await textures.locator('.ws-topbar').waitFor()
    assert.ok(await rail!.evaluate((el) => el.isConnected))
    assert.equal(await textures.locator('.ws-search input').inputValue(), 'project')
    await textures.locator('.ws-search input').fill('')
    assert.equal(documents.length, 0)
    assert.equal(trees.length, 1)
    console.log('首页原位切仓、工作台复用、目录树缓存、位置恢复、JSON 模型预览及导出通过')
    await artist.goto(base + project + '/assets?file=draft.bbmodel')
    const changeLayout = async (name: string) => {
      const shortcut = button(artist, name)
      if (await shortcut.isVisible()) await shortcut.click()
      else {
        await button(artist, '编辑区布局').click()
        await artist.getByRole('menuitem', { name, exact: true }).click()
      }
    }
    await artist.locator('.ws-topbar').waitFor()
    await changeLayout('横向页签')
    await artist.locator('.wb-right [data-tab=details] [role=tab]').waitFor()
    await changeLayout('纵向折叠')
    await artist.locator('.wb-left [data-tab=categories] .wb-fold').click()
    assert.equal(
      await artist.locator('[data-tab=categories] .wb-fold').getAttribute('aria-expanded'),
      'true',
    )
    await artist.locator('[data-tab=details]').dragTo(artist.locator('.wb-bottom .wb-head'))
    await artist.locator('.wb-bottom [data-tab=details]').waitFor()
    await artist.reload()
    await artist.locator('.wb-bottom [data-tab=details]').waitFor()
    await artist.locator('[data-tab=categories] [aria-expanded=true]').waitFor()
    await button(artist, '底部布局').click()
    await artist.getByRole('menuitem', { name: '重置工作区' }).click()
    await artist.locator('.wb-right [data-tab=details]').waitFor()
    await button(artist, '在编辑区打开').click()
    await button(artist, '编辑源码').click()
    const editor = artist.locator('.studio-source')
    await editor.fill('{')
    await button(artist, '保存到暂存区').click()
    await artist.locator('.studio-invalid').waitFor()
    await editor.fill('{"elements":[]}')
    await artist.locator('[data-tab^="doc:"]').dragTo(artist.locator('.wb-right .wb-head').first())
    await artist.locator('.wb-right .studio-source').waitFor()
    assert.equal(await editor.inputValue(), '{"elements":[]}')
    await button(artist, '保存到暂存区').click()
    await artist.locator('.studio-saved').waitFor()
    await artist.locator('.studio-editor a[href$="/staging"]').click()
    await artist
      .getByText(/1 项待提交/)
      .first()
      .waitFor()
    console.log('面板跨区拖放、刷新恢复、重置、JSON 拦截、移动后保留编辑和暂存通过')
    await artist.locator('.staging-statusbar [data-status=ready]').waitFor()
    await artist.reload()
    await artist
      .getByText(/1 项待提交/)
      .first()
      .waitFor()
    const stale = await artistContext.newPage()
    stale.setDefaultTimeout(12000)
    stale.on('pageerror', (e) => errors.push(e.message))
    await stale.goto(base + project + '/staging')
    await stale.locator('.staging-statusbar [data-status=ready]').waitFor()
    const firstBatch = await artist.locator('.staging-changelist-name').innerText()
    await button(artist, '切换修改列表').click()
    await artist.getByRole('menuitem', { name: '新建修改列表' }).click()
    await artist.locator('.staging-statusbar [data-status=ready]').waitFor()
    const secondBatch = await artist.locator('.staging-changelist-name').innerText()
    assert.notEqual(firstBatch, secondBatch)
    await button(stale, '提交审批').click()
    await stale.locator('#staging-submit-title').fill('并发修改')
    await stale.locator('[role=dialog] [data-status=conflict]').waitFor()
    await stale.close()
    await artist.reload()
    await artist.locator('.staging-statusbar [data-status=ready]').waitFor()
    assert.equal(await artist.locator('.staging-changelist-name').innerText(), secondBatch)
    await artist
      .locator('.staging-subbar input[type=file]')
      .first()
      .setInputFiles({
        name: 'rig.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(rig)),
      })
    const model = artist.locator('.staging-file-card[title^="rig.json"]')
    await model.dblclick()
    await artist.locator('.rig canvas').waitFor()
    const angle = artist.getByLabel('旋转 Y', { exact: true })
    await angle.fill('32')
    await angle.press('Enter')
    await button(artist, '动画').click()
    assert.ok(await button(artist, '播放动作').isDisabled())
    const action = artist.getByLabel('编辑动画片段')
    await action.selectOption('1')
    await angle.fill('40')
    await angle.press('Enter')
    await button(artist, '选择关键帧 0').waitFor()
    assert.equal(await angle.inputValue(), '40')
    // 无需手动保存，等待服务器确认再整页刷新。
    await artist.locator('.studio-editor [data-status=ready]').waitFor()
    await artist.reload()
    await model.dblclick()
    assert.equal(await angle.inputValue(), '32')
    await button(artist, '动画').click()
    await action.selectOption('1')
    await button(artist, '选择关键帧 0').waitFor()
    assert.equal(await angle.inputValue(), '40')
    await artist.reload()
    const other = await browser.newPage()
    await login(other, 'artist@example.com', '/staging')
    await other.locator('.staging-file-card[title^="rig.json"]').dblclick()
    assert.equal(await other.getByLabel('旋转 Y', { exact: true }).inputValue(), '32')
    await button(other, '动画').click()
    await other.getByLabel('编辑动画片段').selectOption('1')
    await button(other, '选择关键帧 0').waitFor()
    assert.equal(await other.getByLabel('旋转 Y', { exact: true }).inputValue(), '40')
    other.once('dialog', (d) => void d.accept())
    const replacement = { ...rig, groups: [{ ...rig.groups[0], rotation: [0, 17, 0] }] }
    await other.getByLabel('选择 Blockbench 工程', { exact: true }).setInputFiles({
      name: 'external.bbmodel',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(replacement)),
    })
    await other.waitForFunction(
      () =>
        document.querySelector<HTMLInputElement>('.rig input[aria-label="旋转 Y"]')?.value === '17',
    )
    await other.locator('.studio-editor [data-status=ready]').waitFor()
    await other.reload()
    await other.locator('.staging-file-card[title^="rig.json"]').dblclick()
    assert.equal(await other.getByLabel('旋转 Y', { exact: true }).inputValue(), '17')
    await other.close()
    console.log('JSON 工程暂存、静态姿态、插帧及独立浏览器上下文恢复与回导通过')
    await artist.reload()
    await button(artist, '切换修改列表').click()
    await artist.getByRole('menuitem').filter({ hasText: firstBatch }).click()
    await artist.locator('.staging-file-card[title^="draft.bbmodel"]').waitFor()
    await artist.locator('.staging-statusbar [data-status=ready]').waitFor()
    console.log('多修改列表刷新恢复及阻止旧标签覆盖新草稿通过')
    await artist.goto(base + project + '?tab=releases')
    await button(artist, '接入 Gradle').waitFor()
    assert.equal(await button(artist, '构建密钥').count(), 0)
    assert.equal(await button(artist, '新建发行').count(), 0)
    for (const width of [1440, 1024, 900, 390]) {
      await artist.setViewportSize({ width, height: 844 })
      await button(artist, '接入 Gradle').click()
      const dialog = artist.getByRole('dialog')
      await button(artist, 'Groovy').click()
      await dialog.getByText(/apply from:/).waitFor()
      await button(artist, '二进制插件').click()
      await dialog.getByText(/id 'top\.wcpe\.allinassets' version/).waitFor()
      assert.equal(await button(artist, 'allin-assets.gradle').count(), 0)
      await button(artist, 'Kotlin DSL').click()
      await dialog.getByText(/id\("top\.wcpe\.allinassets"\) version/).waitFor()
      await assertModal(artist)
      await button(artist, '本地脚本').click()
      await dialog.getByText(/apply\(from/).waitFor()
      await assertModal(artist)
      assert.ok(
        await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        '弹窗溢出 ' + width,
      )
      assert.ok(
        await artist.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        '页面溢出 ' + width,
      )
      await artist.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
    }
    await artist.goto(base + project + '/assets')
    await artist.locator('.ide-file-name[title="project.json"]').click()
    await artist.locator('.ide-viewer-dialog').waitFor()
    await assertModal(artist, true)
    await artist.setViewportSize({ width: 667, height: 320 })
    await assertModal(artist, true)
    await button(artist, '返回').click()
    await artist.locator('.ide-viewer-dialog').waitFor({ state: 'detached' })
    assert.deepEqual(errors, [])
    console.log('美术权限、四种宽度和浏览器运行错误检查通过')
  } finally {
    await browser.close()
  }
} finally {
  server.stop(true)
  sqlite.close()
  rmSync(storageRoot, { recursive: true, force: true })
}
