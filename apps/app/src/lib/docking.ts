export const positions = ['left', 'center', 'right', 'bottom'] as const
export type Position = (typeof positions)[number]
export interface Layout {
  zones: Record<Position, string[]>
  right: number
  bottom: number
  folded: boolean
  rightHidden: boolean
  collapsed: string[]
  direction: Record<Position, 'row' | 'column'>
}
export const defaults = (): Layout => ({
  zones: {
    left: [
      'repositories',
      'pending',
      'repoPending',
      'locks',
      'navigation',
      'tree',
      'categories',
      'favorites',
      'settings',
    ],
    center: ['main'],
    right: ['details', 'organization'],
    bottom: ['changes', 'history', 'review'],
  },
  right: 324,
  bottom: 220,
  folded: true,
  rightHidden: false,
  collapsed: ['categories', 'favorites', 'pending', 'locks'],
  direction: { left: 'column', center: 'row', right: 'column', bottom: 'row' },
})
export function moveTab(layout: Layout, id: string, position: Position, before?: string): Layout {
  if (id === 'main' || id === before) return layout
  const zones = { ...layout.zones }
  for (const key of positions) zones[key] = zones[key].filter((v) => v !== id)
  const dest = zones[position]
  const at = before ? dest.indexOf(before) : -1
  dest.splice(at < 0 ? dest.length : Math.max(position === 'center' ? 1 : 0, at), 0, id)
  return {
    ...layout,
    zones,
    rightHidden: position === 'right' ? false : layout.rightHidden,
    collapsed: layout.collapsed.filter((x) => x !== id),
    folded: position === 'bottom' ? false : layout.folded,
  }
}
export function readLayout(raw: string | null): Layout {
  const base = defaults()
  if (!raw) return base
  try {
    const saved = JSON.parse(raw)
    let layout = base
    for (const key of positions) {
      if (!Array.isArray(saved.zones[key])) return base
      for (const id of saved.zones[key])
        if (Object.values(base.zones).flat().includes(id)) layout = moveTab(layout, id, key)
    }
    return {
      ...layout,
      folded: saved.folded !== false,
      rightHidden: saved.rightHidden === true,
      collapsed: Array.isArray(saved.collapsed)
        ? Object.values(base.zones)
            .flat()
            .filter((id) => saved.collapsed.includes(id))
        : base.collapsed,
      direction: Object.fromEntries(
        positions.map((k) => [
          k,
          ['row', 'column'].includes(saved.direction?.[k]) ? saved.direction[k] : base.direction[k],
        ]),
      ) as Layout['direction'],
      right: Number.isFinite(saved.right) ? Math.max(240, Math.min(840, saved.right)) : base.right,
      bottom: Number.isFinite(saved.bottom)
        ? Math.max(138, Math.min(720, saved.bottom))
        : base.bottom,
    }
  } catch {
    return base
  }
}
