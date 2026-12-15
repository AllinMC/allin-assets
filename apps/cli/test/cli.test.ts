import { describe, expect, it } from 'bun:test'
import { CLI_VERSION, HELP_TEXT, run } from '../src/cli'

describe('aa CLI 骨架', () => {
  it('帮助文本包含命令清单', () => {
    expect(HELP_TEXT).toContain('clone')
    expect(HELP_TEXT).toContain('commit')
  })

  it('--help 返回 0', () => {
    expect(run(['--help'])).toBe(0)
  })

  it('--version 输出当前版本', () => {
    expect(CLI_VERSION).toBe('0.1.0')
    expect(run(['--version'])).toBe(0)
  })

  it('未知命令返回 1', () => {
    expect(run(['definitely-not-a-command'])).toBe(1)
  })
})
