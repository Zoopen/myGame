import { audioExtensions, soundAssets, type SoundId, type Voice } from '../data/assetsManifest'
import { loadOverride } from './assetFiles'
import { s } from './session'

const recordings = new Map<SoundId, AudioBuffer>()
const synthesized = new Map<SoundId, AudioBuffer>()
const playing = new Set<AudioBufferSourceNode>()
let context: AudioContext | undefined
let output: GainNode | undefined
let decoder: OfflineAudioContext | undefined

for (const id of Object.keys(soundAssets) as SoundId[]) {
  void loadOverride(soundAssets[id].path, audioExtensions, (bytes) => {
    decoder ??= new OfflineAudioContext(1, 1, 44100)
    return decoder.decodeAudioData(bytes)
  }).then((buffer) => { if (buffer) recordings.set(id, buffer) })
}

// 从真实点击手势调用，首次建图与 resume 都在浏览器的用户激活窗口内。
export function syncSound() {
  if (!s.sound) {
    for (const voice of playing) voice.stop()
    return
  }
  try {
    if (!context) {
      const Audio = window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Audio) return
      context = new Audio()
      output = context.createGain()
      output.gain.value = 0.22
      output.connect(context.destination)
    }
    if (context.state !== 'running') void context.resume().catch(() => {})
  } catch { /* 当前浏览器不可用时保留视觉反馈。 */ }
}

function synthesize(ctx: AudioContext, voices: Voice[]) {
  const rate = ctx.sampleRate
  const length = Math.ceil(rate * Math.max(...voices.map((v) => (v.delay ?? 0) + v.seconds)))
  const buffer = ctx.createBuffer(1, length, rate)
  const samples = buffer.getChannelData(0)
  for (const v of voices) {
    const start = Math.round((v.delay ?? 0) * rate)
    const count = Math.min(Math.round(v.seconds * rate), length - start)
    const attack = (v.attack ?? 0.001) * rate
    let phase = 0
    let frequency = v.hz ?? 1
    const glide = ((v.endHz ?? frequency) / frequency) ** (1 / count)
    for (let i = 0; i < count; i++) {
      const sine = Math.sin(phase)
      const sample = v.wave === 'noise' ? Math.random() * 2 - 1 :
        v.wave === 'triangle' ? 2 * Math.asin(sine) / Math.PI : sine
      const envelope = Math.min(1, i / attack) * Math.exp(-4.2 * i / count) * Math.min(1, (count - i) / 32)
      samples[start + i] += sample * envelope * v.gain
      phase += 2 * Math.PI * frequency / rate
      frequency *= glide
    }
  }
  return buffer
}

export function playSound(id: SoundId, pitch = 1) {
  if (!s.sound || !context || !output) return
  let buffer = recordings.get(id) ?? synthesized.get(id)
  if (!buffer) {
    buffer = synthesize(context, soundAssets[id].voices)
    synthesized.set(id, buffer)
  }
  const source = context.createBufferSource()
  source.buffer = buffer
  source.playbackRate.value = pitch
  source.connect(output)
  playing.add(source)
  source.onended = () => {
    playing.delete(source)
    source.disconnect()
  }
  source.start()
}
