import { expect, it } from 'bun:test'
import { planRelease, type BundleRule } from '../src/release'
const entry = (path: string) => ({ path, sha256: 'a'.repeat(64), size: 1 })
const all: BundleRule = { from: '', to: '', include: ['**/*'], exclude: [] }
it('按相对目录筛选任意格式并映射，** 可匹配零层，多排除规则优先', () => {
  const paths = [
    'art/hero.bbmodel',
    'art/英雄/guard.bbmodel',
    'art/英雄/draft/a.bbmodel',
    'art/a.ogg',
    'art/aa.ogg',
    'art/keep.bundle',
    'art/skip.bundle',
    'artist/hero.bbmodel',
  ]
  const rules = [
    {
      ...all,
      from: 'art',
      to: 'runtime/data',
      include: ['**/*.bbmodel', '?.ogg', '*.bundle'],
      exclude: ['**/draft/**', 'skip.*'],
    },
  ]
  const plan = planRelease(paths.map(entry), rules)
  expect(plan.map((f) => f.path)).toEqual([
    'runtime/data/a.ogg',
    'runtime/data/hero.bbmodel',
    'runtime/data/keep.bundle',
    'runtime/data/英雄/guard.bbmodel',
  ])
  expect(plan[0]?.source).toBe('art/a.ogg')
})
it('拒绝越界、保留目录、无效通配符、大小写碰撞与目录覆盖', () => {
  for (const path of [
    '/bad',
    'x/../a',
    'x//a',
    'C:/out',
    'x\\file',
    'x\0y',
    'x/.',
    'META-INF/services/loader',
    'WEB-INF/a',
    'a.class',
  ]) {
    expect(() => planRelease([entry(path)], [all])).toThrow()
  }
  for (const paths of [
    ['a', 'A'],
    ['a', 'a/b'],
    ['a/é', 'a/e\u0301'],
  ]) {
    expect(() => planRelease(paths.map(entry), [all])).toThrow()
  }
  expect(() => planRelease([entry('a')], [{ ...all, include: ['ab**c'] }])).toThrow()
  expect(() => planRelease([entry('a')], [{ ...all, exclude: ['**'] }])).toThrow()
  expect(() => planRelease([{ ...entry('a'), size: 1024 ** 3 + 1 }], [all])).toThrow()
})
