import { describe, expect, it } from 'bun:test'
import { fileTypeLabel, isHtmlPath, isTextPath } from '../src/lib/format'

describe('format 文本类型识别', () => {
  it('HTML / CSS / JS / TS 等代码文件可按文本预览', () => {
    expect(isTextPath('textures/minecraft_ore_ui_material_3 (1).html')).toBe(true)
    expect(isTextPath('styles/theme.css')).toBe(true)
    expect(isTextPath('scripts/app.tsx')).toBe(true)
    expect(isTextPath('notes/readme.txt')).toBe(true)
  })

  it('图片 / 模型 / 音频不应按文本预览', () => {
    expect(isTextPath('textures/wood.svg')).toBe(false)
    expect(isTextPath('models/chair.bbmodel')).toBe(false)
    expect(isTextPath('audio/click.wav')).toBe(false)
  })

  it('HTML 类型标签显示为 HTML 文档', () => {
    expect(fileTypeLabel('page/index.html')).toBe('HTML 文档')
  })

  it('HTML / HTM 文件可识别为网页预览对象', () => {
    expect(isHtmlPath('page/index.html')).toBe(true)
    expect(isHtmlPath('page/index.htm')).toBe(true)
    expect(isHtmlPath('scripts/app.tsx')).toBe(false)
  })
})
