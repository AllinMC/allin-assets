import { useEffect, useId, useState } from 'react'
export function FontPreview({ url }: { url: string }) {
  const [text, setText] = useState('字体预览 · 字形示例\nAllinAssets 0123456789')
  const [size, setSize] = useState(26)
  const family = 'allin' + useId().replace(/\W/g, '')
  const [status, setStatus] = useState('正在加载字体…')
  useEffect(() => {
    let dead = false
    const font = new FontFace(family, 'url("' + url + '")')
    void font
      .load()
      .then(() => {
        if (!dead) {
          document.fonts.add(font)
          setStatus('')
        }
      })
      .catch(() => {
        if (!dead) setStatus('字体加载失败')
      })
    return () => {
      dead = true
      document.fonts.delete(font)
    }
  }, [family, url])
  return (
    <div className="studio-font">
      <div className="studio-row">
        <input
          type="range"
          value={size}
          min="12"
          max="100"
          aria-label="预览字号"
          onChange={(e) => setSize(Number(e.target.value))}
        />
        <output>{size}px</output>
      </div>
      {status ? (
        <span className="studio-hint">{status}</span>
      ) : (
        <textarea
          aria-label="字体试排"
          value={text}
          onChange={(e) => setText(e.target.value)}
          style={{ fontFamily: family, fontSize: size }}
        />
      )}
    </div>
  )
}
