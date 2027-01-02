/** 用临时数据库验证管理端真实交互，账号、会话和凭据均只在测试进程内使用。 */
import assert from 'node:assert/strict'
import { rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { createApp } from '../src/interfaces/http/app'
import { makeTestApp, signupAndLogin } from './helpers'

const { db, sqlite, storage, storageRoot } = makeTestApp()
const app = createApp(db, { storage, adminRoot: resolve(import.meta.dir, '../../admin/dist') })
const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: app.fetch })
const origin = 'http://127.0.0.1:' + server.port
const browser = await chromium.launch()
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 840 } })
  page.setDefaultTimeout(12000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.name))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const link = (name: string) => page.getByRole('link', { name, exact: true })
  const field = (name: string) => page.getByLabel(name, { exact: true })
  const heading = (name: string) => page.getByRole('heading', { name, exact: true }).waitFor()
  const save = async (name: string, method = 'PATCH') => {
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === method),
      button(name).click(),
    ])
    assert.ok(response.ok(), name + ' ' + response.status())
    await page.locator('[role=dialog]').waitFor({ state: 'detached' })
  }
  const narrow = async () => {
    await page.setViewportSize({ width: 390, height: 760 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await page.setViewportSize({ width: 1280, height: 840 })
  }
  const password = crypto.randomUUID()
  await page.goto(origin + '/admin/')
  await heading('设置首位管理员')
  await field('管理员名称').fill('测试管理员')
  await field('管理员邮箱').fill('platform@example.com')
  await field('密码').fill(password)
  await button('创建并登录').click()
  await heading('组织管理')
  await link('平台设置').click()
  await field('公开注册').click()
  await field('单对象上限不限').click()
  await field('单对象上限').fill('8')
  await field('单对象上限单位').selectOption('2')
  await save('保存平台设置')
  await page.reload()
  await field('单对象上限').waitFor()
  assert.equal(await field('单对象上限').inputValue(), '8')
  assert.equal(await field('单对象上限单位').inputValue(), '2')
  await signupAndLogin(app, 'lead@example.com')
  const cookie = await signupAndLogin(app, 'artist@example.com')
  await link('组织管理').click()
  await button('新建组织').click()
  await field('组织名称').fill('素材中心')
  await field('组织标识').fill('studio')
  await field('首位所有者').fill('lead@example.com')
  await field('选择用户').selectOption({ index: 1 })
  await save('创建组织', 'POST')
  await heading('素材中心')
  await button('添加成员').click()
  await field('选择用户').selectOption({ index: 1 })
  await save('确认保存', 'POST')
  await button('修改角色').click()
  await field('组织角色').selectOption('reviewer')
  await save('确认保存')
  const member = () => app.request('/api/v1/orgs/studio', { headers: { cookie } })
  assert.equal(((await (await member()).json()) as { role: string }).role, 'reviewer')
  await narrow()
  await button('配额与设置').click()
  await field('总容量不限').click()
  await field('总容量').fill('0')
  await field('组织名称').fill('制作组')
  await save('保存组织设置')
  await heading('制作组')
  const org = (
    (await (await member()).json()) as { org: { quotaStorage: number; quotaObjectSize: number } }
  ).org
  assert.equal(org.quotaStorage, 0)
  assert.equal(org.quotaObjectSize, 8 * 1024 ** 2)
  await link('查看组织审计').click()
  await field('操作类型').selectOption('admin.member.role')
  await button('查询').click()
  await page.getByText('artist → reviewer', { exact: true }).waitFor()
  await narrow()
  await link('返回 /studio').click()
  await button('移除 artist').click()
  await save('确认移除', 'DELETE')
  assert.equal((await member()).status, 404)
  await link('管理员').click()
  await page.locator('tbody tr').first().waitFor()
  assert.ok(!(await page.locator('main').innerText()).includes('platform@example.com'))
  await link('平台设置').click()
  await field('公开注册').click()
  await save('保存平台设置')
  await button('退出').click()
  await heading('登录管理端')
  await page.reload()
  await heading('登录管理端')
  assert.equal((await page.request.get(origin + '/api/v1/admin/orgs')).status(), 401)
  assert.deepEqual(errors, [])
  console.log('管理端引导、独立登录、成员权限、配额、生效验证、审计和退出通过')
} finally {
  await browser.close()
  server.stop(true)
  sqlite.close()
  rmSync(storageRoot, { recursive: true, force: true })
}
