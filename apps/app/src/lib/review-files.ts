import type { ChangeAction, SubmissionChange } from '@allin-assets/api-client'

export interface ReviewFileNode {
  name: string
  path: string
  kind: 'folder' | 'file'
  action?: ChangeAction
  fileCount?: number
  children?: ReviewFileNode[]
}

/** 按审批单变更路径构建文件树（文件夹在前，文件保留新增 / 修改 / 删除动作） */
export function buildReviewFileTree(changes: SubmissionChange[]): ReviewFileNode[] {
  const root: ReviewFileNode = { name: '', path: '', kind: 'folder', children: [], fileCount: 0 }
  const folders = new Map<string, ReviewFileNode>([['', root]])

  for (const change of changes) {
    const fullPath = change.path.trim()
    if (!fullPath) continue
    const parts = fullPath.split('/').filter(Boolean)
    if (parts.length === 0) continue

    root.fileCount = (root.fileCount ?? 0) + 1
    let current = root
    let prefix = ''
    for (let index = 0; index < parts.length - 1; index += 1) {
      const name = parts[index]!
      prefix = prefix ? `${prefix}/${name}` : name
      let folder = folders.get(prefix)
      if (!folder) {
        folder = { name, path: prefix, kind: 'folder', children: [], fileCount: 0 }
        folders.set(prefix, folder)
        current.children!.push(folder)
      }
      folder.fileCount = (folder.fileCount ?? 0) + 1
      current = folder
    }

    current.children!.push({
      name: parts[parts.length - 1]!,
      path: fullPath,
      kind: 'file',
      action: change.action,
    })
  }

  const sortNodes = (nodes: ReviewFileNode[]) => {
    nodes.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1
      return a.name.localeCompare(b.name)
    })
    for (const node of nodes) if (node.children) sortNodes(node.children)
  }
  sortNodes(root.children!)
  return root.children ?? []
}

/** 收集文件树中的全部文件夹路径，供全部展开 / 全部收缩使用 */
export function collectReviewFolderPaths(nodes: ReviewFileNode[]): string[] {
  const paths: string[] = []
  const walk = (list: ReviewFileNode[]) => {
    for (const node of list) {
      if (node.kind !== 'folder') continue
      paths.push(node.path)
      if (node.children) walk(node.children)
    }
  }
  walk(nodes)
  return paths
}
