/** 无损 PCM 副本，不能把 WAV 字节覆盖回 OGG。 */
export function clipWav(buffer: AudioBuffer, start: number, end: number, gain: number) {
  const rate = buffer.sampleRate
  const channels = buffer.numberOfChannels
  const first = Math.max(0, Math.floor(start * rate))
  const frames = Math.min(buffer.length, Math.round(end * rate)) - first
  if (frames <= 0 || frames * channels > 32 * 1024 * 1024)
    throw Error('请选取非空且小于 64 MiB 的音频片段')
  const bytes = frames * channels * 2
  const view = new DataView(new ArrayBuffer(44 + bytes))
  const tag = (offset: number, text: string) =>
    [...text].forEach((v, i) => view.setUint8(offset + i, v.charCodeAt(0)))
  const word = (offset: number, value: number) => view.setUint16(offset, value, true)
  const number = (offset: number, value: number) => view.setUint32(offset, value, true)
  tag(0, 'RIFF')
  number(4, 36 + bytes)
  tag(8, 'WAVE')
  tag(12, 'fmt ')
  number(16, 16)
  word(20, 1)
  word(22, channels)
  number(24, rate)
  number(28, rate * channels * 2)
  word(32, channels * 2)
  word(34, 16)
  tag(36, 'data')
  number(40, bytes)
  for (let c = 0; c < channels; c++) {
    const track = buffer.getChannelData(c)
    for (let i = 0; i < frames; i++) {
      const v = Math.max(-1, Math.min(1, track[first + i]! * gain))
      view.setInt16(44 + 2 * (i * channels + c), Math.round(v * (v < 0 ? 32768 : 32767)), true)
    }
  }
  return new Blob([view.buffer], { type: 'audio/wav' })
}
export function peaks(buffer: AudioBuffer, bars: number) {
  const track = buffer.getChannelData(0)
  return Array.from({ length: bars }, (_, i) => {
    let max = 0
    for (
      let n = Math.floor((i * track.length) / bars);
      n < Math.floor(((i + 1) * track.length) / bars);
      n++
    )
      max = Math.max(max, Math.abs(track[n]!))
    return Math.round(100 * max)
  })
}
