import { afterAll, beforeAll, describe, expect, it } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { run } from '../src/cli'
import type { CliContext } from '../src/context'

const serverEntry = resolve(import.meta.dir, '../../server/src/index.ts')

let dir = ''
let homeDir = ''
let baseUrl = ''
let proc: ReturnType<typeof Bun.spawn> | undefined

async function freePort(): Promise<number> {
  const probe = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response('ok') })
  const port = probe.port
  probe.stop(true)
  if (port === undefined) throw new Error('无法获取空闲端口')
  return port
}

function makeCtx(cwd: string): { ctx: CliContext; out: string[]; err: string[] } {
  const out: string[] = []
  const err: string[] = []
  return {
    out,
    err,
    ctx: {
      cwd,
      env: { AA_HOME: homeDir },
      stdout: (line: string) => out.push(line),
      stderr: (line: string) => err.push(line),
    },
  }
}

async function cli(
  cwd: string,
  args: string[],
): Promise<{ code: number; out: string; err: string }> {
  const { ctx, out, err } = makeCtx(cwd)
  const code = await run(args, ctx)
  return { code, out: out.join('\n'), err: err.join('\n') }
}

function configToken(): string {
  const config = JSON.parse(readFileSync(join(homeDir, 'config.json'), 'utf8')) as { token: string }
  return config.token
}

async function approveAndMerge(token: string, submissionId: string): Promise<void> {
  const headers = { 'content-type': 'application/json', authorization: `Bearer ${token}` }
  const review = await fetch(
    `${baseUrl}/api/v1/orgs/studio/repos/props/submissions/${submissionId}/reviews`,
    { method: 'POST', headers, body: JSON.stringify({ verdict: 'approve' }) },
  )
  expect(review.status).toBe(200)
  const merge = await fetch(
    `${baseUrl}/api/v1/orgs/studio/repos/props/submissions/${submissionId}/merge`,
    { method: 'POST', headers },
  )
  expect(merge.status).toBe(200)
}

function submissionIdFrom(output: string): string {
  const match = /已创建审批单 (\S+?)（/.exec(output)
  if (!match?.[1]) throw new Error(`未从输出里找到审批单 id：${output}`)
  return match[1]
}

describe('aa CLI 端到端全流程', () => {
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'aa-e2e-'))
    homeDir = join(dir, 'aa-home')
    const port = await freePort()
    baseUrl = `http://127.0.0.1:${port}`
    proc = Bun.spawn([process.execPath, 'run', serverEntry], {
      env: {
        ...process.env,
        HOST: '127.0.0.1',
        PORT: String(port),
        DATABASE_PATH: join(dir, 'e2e.db'),
        STORAGE_ROOT: join(dir, 'storage'),
        BOOTSTRAP_ADMIN_EMAIL: 'admin@example.com',
        BOOTSTRAP_ADMIN_PASSWORD: 'adminpass123',
      },
      stdout: 'ignore',
      stderr: 'ignore',
    })
    let ready = false
    for (let i = 0; i < 100; i++) {
      try {
        const res = await fetch(`${baseUrl}/health`)
        if (res.ok) {
          ready = true
          break
        }
      } catch {
        // 还没起来
      }
      await Bun.sleep(50)
    }
    if (!ready) throw new Error('server 未在预期时间内启动')

    // 管理端打开注册开关，注册 owner 账号
    const adminLogin = await fetch(`${baseUrl}/api/v1/admin/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'admin@example.com', password: 'adminpass123' }),
    })
    const adminCookie = adminLogin.headers
      .getSetCookie()
      .map((item) => item.split(';')[0] ?? '')
      .find((pair) => pair.startsWith('admin_session='))
    if (!adminCookie) throw new Error('管理端登录失败')
    const settings = await fetch(`${baseUrl}/api/v1/admin/settings`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: adminCookie },
      body: JSON.stringify({ registrationEnabled: true }),
    })
    expect(settings.status).toBe(200)

    const register = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'owner@example.com',
        password: 'password123',
        displayName: 'Owner',
      }),
    })
    expect(register.status).toBe(201)
  }, 30000)

  afterAll(() => {
    proc?.kill()
  })

  it('login → org/repo → clone → add/commit → 审批合并 → update/log/diff → revert → 第二轮 → lock', async () => {
    // 登录并保存令牌
    let r = await cli(dir, ['login', '--server', baseUrl, 'owner@example.com', 'password123'])
    expect(r.code).toBe(0)
    expect(r.out).toContain('已登录 owner@example.com')

    // 组织 / 仓库
    r = await cli(dir, ['org', 'create', 'studio', 'Studio'])
    expect(r.code).toBe(0)
    r = await cli(dir, ['org', 'list'])
    expect(r.code).toBe(0)
    expect(r.out).toContain('studio')

    r = await cli(dir, ['repo', 'create', 'studio', 'props', 'Props'])
    expect(r.code).toBe(0)
    r = await cli(dir, ['repo', 'list', 'studio'])
    expect(r.out).toContain('props')

    // clone（空仓库 r0）
    r = await cli(dir, ['clone', 'studio/props', 'work'])
    expect(r.code).toBe(0)
    expect(r.out).toContain('已克隆 studio/props')
    const work = join(dir, 'work')
    expect(existsSync(join(work, '.aa', 'manifest.json'))).toBe(true)

    // 新增文件 → status → add → commit
    mkdirSync(join(work, 'textures'), { recursive: true })
    writeFileSync(join(work, 'textures', 'wood.png'), 'wood v1')
    r = await cli(work, ['status'])
    expect(r.out).toContain('A  textures/wood.png')

    r = await cli(work, ['add', '.'])
    expect(r.code).toBe(0)
    r = await cli(work, ['commit', '-m', 'r1 初始资源'])
    expect(r.code).toBe(0)
    const id1 = submissionIdFrom(r.out)

    // 审批通过并合并 → r1
    const token = configToken()
    await approveAndMerge(token, id1)

    // update：本地文件内容与 r1 一致，只推进清单
    r = await cli(work, ['update'])
    expect(r.code).toBe(0)
    expect(r.out).toContain('已更新 r0 → r1')
    const manifest1 = JSON.parse(readFileSync(join(work, '.aa', 'manifest.json'), 'utf8')) as {
      revision: number
      files: Record<string, { sha256: string; size: number }>
    }
    expect(manifest1.revision).toBe(1)
    expect(manifest1.files['textures/wood.png']).toBeDefined()

    // status 干净；log / diff
    r = await cli(work, ['status'])
    expect(r.out).toContain('工作副本干净（r1）')
    r = await cli(work, ['log'])
    expect(r.out).toContain('r1 初始资源')
    r = await cli(work, ['diff', '0', '1'])
    expect(r.out).toContain('A  textures/wood.png')

    // 本地改动 → revert（单路径 / 全部）
    writeFileSync(join(work, 'textures', 'wood.png'), 'wood v2')
    writeFileSync(join(work, 'textures', 'extra.png'), 'extra v1')
    r = await cli(work, ['status'])
    expect(r.out).toContain('M  textures/wood.png')
    expect(r.out).toContain('A  textures/extra.png')

    r = await cli(work, ['revert', 'textures/wood.png'])
    expect(r.code).toBe(0)
    expect(readFileSync(join(work, 'textures', 'wood.png'), 'utf8')).toBe('wood v1')
    r = await cli(work, ['revert'])
    expect(r.code).toBe(0)
    expect(existsSync(join(work, 'textures', 'extra.png'))).toBe(false)
    r = await cli(work, ['status'])
    expect(r.out).toContain('工作副本干净（r1）')

    // 第二轮：修改 + 新增 → commit → 审批合并 → update → r2
    writeFileSync(join(work, 'textures', 'wood.png'), 'wood v2')
    writeFileSync(join(work, 'textures', 'extra.png'), 'extra v1')
    r = await cli(work, ['add', '.'])
    expect(r.code).toBe(0)
    r = await cli(work, ['commit', '-m', 'r2 调整资源'])
    expect(r.code).toBe(0)
    const id2 = submissionIdFrom(r.out)
    await approveAndMerge(token, id2)

    r = await cli(work, ['update'])
    expect(r.code).toBe(0)
    expect(r.out).toContain('已更新 r1 → r2')
    r = await cli(work, ['log'])
    expect(r.out).toContain('r2 调整资源')
    expect(r.out).toContain('r1 初始资源')
    r = await cli(work, ['diff', '1', '2'])
    expect(r.out).toContain('M  textures/wood.png')
    expect(r.out).toContain('A  textures/extra.png')
    r = await cli(work, ['status'])
    expect(r.out).toContain('工作副本干净（r2）')

    // 文件锁
    r = await cli(work, ['lock', 'textures/wood.png'])
    expect(r.code).toBe(0)
    expect(r.out).toContain('已锁定 textures/wood.png')
    r = await cli(work, ['locks'])
    expect(r.out).toContain('textures/wood.png')
    r = await cli(work, ['unlock', 'textures/wood.png'])
    expect(r.code).toBe(0)
    r = await cli(work, ['locks'])
    expect(r.out).toContain('无锁')

    // 从已合并修订发布，锁文件只含固定版本及校验信息。
    mkdirSync(join(work, 'assets/game/textures'), { recursive: true })
    writeFileSync(
      join(work, 'assets/game/textures/bear.png'),
      Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        'base64',
      ),
    )
    expect((await cli(work, ['add', '.'])).code).toBe(0)
    const submitted = await cli(work, ['commit', '-m', 'r3 英灵头像'])
    await approveAndMerge(token, submissionIdFrom(submitted.out))
    expect((await cli(work, ['release', 'publish', 'studio/props', '1.0.0', '3'])).code).toBe(0)
    expect((await cli(work, ['release', 'list', 'studio/props'])).out).toContain('1.0.0')
    const locked = await cli(work, ['release', 'lock', 'studio/props', '1.0.0'])
    expect(locked.code).toBe(0)
    expect(locked.out).toMatch(
      /^group=top\.wcpe\.allinassets\.studio\nartifact=props\nversion=1\.0\.0\nrevision=3\nrecipe=minecraft-textures-v1\nsha256=[a-f0-9]{64}$/,
    )
    expect((await cli(work, ['release', 'lock', 'studio/props', '1.0.1'])).code).toBe(1)
    const rulesFile = join(dir, 'rules.json')
    writeFileSync(
      rulesFile,
      JSON.stringify([{ from: 'assets/game', to: 'out', include: ['**/*.png'] }]),
    )
    const custom = await cli(work, [
      'release',
      'publish',
      'studio/props',
      '2.0.0',
      '3',
      '--rules',
      rulesFile,
    ])
    expect(custom.code).toBe(0)
    const batch = await cli(work, ['release', 'lock-many', 'studio/props@2.0.0'])
    expect(batch.code).toBe(0)
    expect(batch.out).toContain('STUDIO__PROPS.recipe=resource-bundle-v1')
    expect(batch.out).not.toContain('aar_')
    expect(
      (await cli(work, ['release', 'lock-many', 'studio/props@2.0.0', 'studio/props@1.0.0'])).code,
    ).toBe(1)
    expect((await cli(work, ['update'])).code).toBe(0)

    // 本地 diff（无参数）
    writeFileSync(join(work, 'textures', 'wood.png'), 'dirty')
    r = await cli(work, ['diff'])
    expect(r.out).toContain('M  textures/wood.png')
  }, 60000)
})
