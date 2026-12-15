import { describe, expect, it } from 'bun:test'
import { CLI_VERSION, HELP_TEXT, run } from '../src/cli'

function makeCtx() {
  const out: string[] = []
  const err: string[] = []
  return {
    out,
    err,
    ctx: {
      cwd: process.cwd(),
      env: {},
      stdout: (line: string) => out.push(line),
      stderr: (line: string) => err.push(line),
    },
  }
}

describe('aa CLI 骨架', () => {
  it('帮助文本包含命令清单', () => {
    expect(HELP_TEXT).toContain('clone')
    expect(HELP_TEXT).toContain('commit')
    expect(HELP_TEXT).toContain('add')
  })

  it('--help 返回 0', async () => {
    const { ctx, out } = makeCtx()
    expect(await run(['--help'], ctx)).toBe(0)
    expect(out.join('\n')).toContain('AllinAssets CLI')
  })

  it('--version 输出当前版本', async () => {
    const { ctx, out } = makeCtx()
    expect(CLI_VERSION).toBe('0.1.0')
    expect(await run(['--version'], ctx)).toBe(0)
    expect(out[0]).toBe(CLI_VERSION)
  })

  it('未知命令返回 1', async () => {
    const { ctx, err } = makeCtx()
    expect(await run(['definitely-not-a-command'], ctx)).toBe(1)
    expect(err.join('\n')).toContain('未知命令')
  })
})
