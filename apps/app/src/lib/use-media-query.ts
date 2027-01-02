import { useEffect, useState } from 'react'

/** 订阅 CSS 媒体查询（用于移动端 / 窄屏的布局与交互分支） */
export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches)

  useEffect(() => {
    const media = window.matchMedia(query)
    const update = () => setMatches(media.matches)
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [query])

  return matches
}

/** 手机 / 小屏断点（≤820px） */
export const MOBILE_QUERY = '(max-width: 820px)'

export function useIsMobile(): boolean {
  return useMediaQuery(MOBILE_QUERY)
}
