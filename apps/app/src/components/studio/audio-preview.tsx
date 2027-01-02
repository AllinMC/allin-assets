import { useEffect, useRef, useState } from 'react'
import { Pause, Play, Repeat2, Scissors, SkipBack, Volume2 } from 'lucide-react'
import { Speed } from '../bbmodel-preview'
import { usePanelVisible } from './workbench'
import { clipWav, peaks } from '@/lib/wave'
import { toast } from 'sonner'

export function AudioPreview({ url, save }: { url: string; save?: (blob: Blob) => void }) {
  const ref = useRef<HTMLAudioElement>(null)
  const [wave, setWave] = useState<number[]>([])
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [loop, setLoop] = useState(false)
  const [volume, setVolume] = useState(1)
  const [error, setError] = useState('')
  const [start, setStart] = useState(0)
  const [end, setEnd] = useState(0)
  const [buffer, setBuffer] = useState<AudioBuffer>()
  const visible = usePanelVisible()
  useEffect(() => {
    let dead = false
    const ctrl = new AbortController()
    const audio = ref.current
    async function decode() {
      const res = await fetch(url, { signal: ctrl.signal })
      const blob = await res.blob()
      if (blob.size > 24 * 1024 * 1024) throw Error()
      const ctx = new OfflineAudioContext(2, 1, 44100)
      const decoded = await ctx.decodeAudioData(await blob.arrayBuffer())
      if (dead) return
      setBuffer(decoded)
      setWave(peaks(decoded, 164))
    }
    void decode().catch(() => {
      if (!dead) setError('波形不可用，可尝试直接播放')
    })
    return () => {
      dead = true
      ctrl.abort()
      audio?.pause()
    }
  }, [url])
  const seek = (t: number) => {
    const a = ref.current
    if (a && duration) {
      a.currentTime = Math.max(0, Math.min(t, duration))
      setTime(a.currentTime)
    }
  }
  const toggle = () => {
    const a = ref.current
    if (!a) return
    if (!a.paused) {
      a.pause()
      return
    }
    if (a.currentTime < start || a.currentTime >= end - 0.001) seek(start)
    a.playbackRate = speed
    a.volume = volume
    void a.play().catch(() => setError('无法播放此音频，请检查文件编码'))
  }
  useEffect(() => {
    const a = ref.current
    if (!a) return
    a.playbackRate = speed
    a.volume = volume
    if (!visible) {
      a.pause()
      return
    }
    if (!playing) return
    const timer = window.setInterval(() => {
      if (a.currentTime >= end) {
        if (loop) {
          a.currentTime = start
          if (a.paused) void a.play().catch(() => setError('无法继续播放'))
        } else {
          a.pause()
          a.currentTime = end
        }
      }
      setTime(a.currentTime)
    }, 32)
    return () => clearInterval(timer)
  }, [visible, playing, start, end, loop, speed, volume])
  return (
    <div className="studio-audio">
      <audio
        ref={ref}
        src={url}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const n = e.currentTarget.duration
          if (Number.isFinite(n)) {
            setDuration(n)
            setEnd(n)
          }
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => setError('浏览器无法播放该格式')}
        onEnded={(e) => {
          if (loop) {
            seek(start)
            void e.currentTarget.play().catch(() => setError('无法继续播放'))
          } else setTime(duration)
        }}
      />
      <div className="studio-hint">
        {buffer
          ? 'PCM 预览 · ' + buffer.sampleRate / 1000 + ' kHz · ' + buffer.numberOfChannels + ' 声道'
          : '音频预览'}
      </div>
      <div className="studio-wave">
        <div className="studio-bars">
          {wave.map((v, i) => {
            const t = (duration * i) / wave.length
            return (
              <i
                key={i}
                style={{
                  height: Math.max(2, v) + '%',
                  opacity: t < start || t > end ? 0.22 : 1,
                  background: t < time ? 'var(--ide-link)' : 'var(--ide-text-soft)',
                }}
              />
            )
          })}
        </div>
        <div
          className="studio-cursor"
          style={{ left: duration ? (time / duration) * 100 + '%' : '0%' }}
        />
        <input
          type="range"
          min={0}
          max={duration}
          step=".001"
          value={time}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label="音频进度"
        />
      </div>
      <div className="studio-playback">
        <div className="studio-row">
          <button
            className="studio-primary"
            aria-label={playing ? '暂停音频' : '播放音频'}
            disabled={!duration}
            onClick={toggle}
          >
            {playing ? <Pause /> : <Play />}
          </button>
          <button title="回到起点" aria-label="回到音频起点" onClick={() => seek(start)}>
            <SkipBack />
          </button>
          <button
            title="循环"
            aria-label="循环音频"
            aria-pressed={loop}
            onClick={() => setLoop(!loop)}
          >
            <Repeat2 />
          </button>
          <Speed value={speed} set={setSpeed} />
          <output style={{ marginLeft: 'auto' }}>
            {time.toFixed(2)} / {duration.toFixed(2)}s
          </output>
        </div>
        <div className="studio-row">
          <Volume2 size={14} />
          <input
            aria-label="音量"
            type="range"
            min="0"
            max="1"
            step=".01"
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
          />
          <output>{Math.round(volume * 100)}%</output>
        </div>
        {!!save && (
          <>
            <div className="studio-row studio-trim">
              <label>
                起点{' '}
                <input
                  aria-label="起点秒数"
                  type="number"
                  step=".01"
                  min="0"
                  max={end}
                  value={Number(start.toFixed(3))}
                  onChange={(e) => {
                    const n = Math.max(0, Math.min(end - 0.001, Number(e.target.value)))
                    setStart(n)
                    seek(n)
                  }}
                />
              </label>
              <label>
                终点{' '}
                <input
                  aria-label="终点秒数"
                  type="number"
                  step=".01"
                  min={start}
                  max={duration}
                  value={Number(end.toFixed(3))}
                  onChange={(e) =>
                    setEnd(Math.min(duration, Math.max(start + 0.001, Number(e.target.value))))
                  }
                />
              </label>
              <button
                onClick={() => {
                  setStart(0)
                  setEnd(duration)
                  setVolume(1)
                  seek(0)
                }}
              >
                重置
              </button>
              <button
                className="studio-primary"
                disabled={!buffer || !duration}
                onClick={() => {
                  try {
                    save(clipWav(buffer!, start, end, volume))
                  } catch (e) {
                    toast.error((e as Error).message)
                  }
                }}
              >
                <Scissors />
                暂存 WAV 副本
              </button>
            </div>
            <p className="studio-hint">点击波形定位。副本应用选区和音量，保留原速。原文件不变。</p>
          </>
        )}
      </div>
      {error && (
        <div className="studio-hint" role="alert">
          {error}
        </div>
      )}
    </div>
  )
}
