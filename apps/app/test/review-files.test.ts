import { describe, expect, it } from 'bun:test'
import { buildReviewFileTree, collectReviewFolderPaths } from '../src/lib/review-files'

describe('审批文件树构建', () => {
  it('按路径聚合文件夹并保留文件变更动作', () => {
    const tree = buildReviewFileTree([
      { path: 'textures/wood.svg', action: 'add' },
      { path: 'models/chair.bbmodel', action: 'modify' },
      { path: 'readme.txt', action: 'delete' },
    ])

    expect(tree.map((node) => `${node.kind}:${node.name}`)).toEqual([
      'folder:models',
      'folder:textures',
      'file:readme.txt',
    ])
    expect(tree[0]?.fileCount).toBe(1)
    expect(tree[1]?.fileCount).toBe(1)
    expect(tree[1]?.children?.[0]).toMatchObject({
      kind: 'file',
      name: 'wood.svg',
      action: 'add',
    })
    expect(collectReviewFolderPaths(tree)).toEqual(['models', 'textures'])
  })

  it('支持多层嵌套目录与全部文件夹路径收集', () => {
    const tree = buildReviewFileTree([
      { path: 'textures/ui/ore/button.png', action: 'add' },
      { path: 'textures/ui/panel.png', action: 'modify' },
    ])

    expect(tree[0]).toMatchObject({ kind: 'folder', name: 'textures', fileCount: 2 })
    expect(tree[0]?.children?.[0]).toMatchObject({
      kind: 'folder',
      name: 'ui',
      fileCount: 2,
    })
    expect(collectReviewFolderPaths(tree)).toEqual(['textures', 'textures/ui', 'textures/ui/ore'])
  })
})
