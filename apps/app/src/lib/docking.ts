export const positions = ['left', 'center', 'right', 'bottom'] as const
export type Position = (typeof positions)[number]
export interface Layout {
  zones: Record<Position, string[]>
  right: number
  bottom: number
  folded: boolean
}
export const defaults = (): Layout => ({
  zones: {
    left: [
      'repositories',
      'pending',
      'repoPending',
      'locks',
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
})
export function moveTab(layout: Layout, id: string, position: Position, before?: string): Layout {
  if (id === 'main' || id === before) return layout
  const zones = { ...layout.zones }
  for (const key of positions) zones[key] = zones[key].filter((v) => v !== id)
  const dest = zones[position]
  const at = before ? dest.indexOf(before) : -1
  dest.splice(at < 0 ? dest.length : Math.max(position === 'center' ? 1 : 0, at), 0, id)
  return { ...layout, zones, folded: position === 'bottom' ? false : layout.folded }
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
      right: Number.isFinite(saved.right) ? Math.max(240, Math.min(840, saved.right)) : base.right,
      bottom: Number.isFinite(saved.bottom)
        ? Math.max(138, Math.min(720, saved.bottom))
        : base.bottom,
    }
  } catch {
    return base
  }
}
