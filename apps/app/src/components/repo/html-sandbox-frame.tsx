import { useLayoutEffect, useRef, useState } from 'react'
import { cn } from '@allin-assets/ui'

/** HTML 网页渲染的参考视口宽度：按桌面常见宽度渲染，再整体等比缩放到容器尺寸 */
const HTML_REF_WIDTH = 1280
/** 参考视口高度：只影响比例缩放时的内容布局基准，实际高度随容器与缩放比联动 */
const HTML_REF_HEIGHT = 800

/**
 * HTML 网页沙箱 iframe：
 * - 允许脚本运行以便呈现交互页面，但不授予同源权限，避免读取宿主 Cookie / 存储
 * - 以固定参考视口渲染网页，再用 transform 等比缩放到容器大小，
 *   效果与图片缩放一致：窗口越大内容越大，窗口越小内容越小，始终填满宽度
 */
export function HtmlSandboxFrame({
  src,
  title,
  className,
}: {
  src: string
  title: string
  className?: string
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)

  useLayoutEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    const update = () => {
      const rect = wrap.getBoundingClientRect()
      setSize((prev) => {
        const width = Math.max(0, Math.floor(rect.width))
        const height = Math.max(0, Math.floor(rect.height))
        if (prev && prev.width === width && prev.height === height) return prev
        return { width, height }
      })
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(wrap)
    return () => observer.disconnect()
  }, [])

  const scale = size && size.width > 0 ? size.width / HTML_REF_WIDTH : 1
  const frameWidth = size && size.width > 0 ? size.width / scale : HTML_REF_WIDTH
  const frameHeight = size && size.height > 0 ? size.height / scale : HTML_REF_HEIGHT

  return (
    <div ref={wrapRef} className={cn('ide-html-scale-wrap', className)}>
      {size && size.width > 0 && size.height > 0 ? (
        <iframe
          className="ide-html-frame"
          src={src}
          title={title}
          sandbox="allow-scripts allow-forms allow-modals allow-popups allow-pointer-lock"
          referrerPolicy="no-referrer"
          allow="fullscreen"
          style={{
            width: `${frameWidth}px`,
            height: `${frameHeight}px`,
            transform: `scale(${scale})`,
          }}
        />
      ) : null}
    </div>
  )
}
