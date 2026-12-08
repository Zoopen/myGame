import { sheetExtensions, vfxAssets, type VfxId } from '../data/assetsManifest'
import { loadOverride } from './assetFiles'

const sheets = new Map<VfxId, HTMLImageElement>()
for (const id of Object.keys(vfxAssets) as VfxId[]) {
  const spec = vfxAssets[id]
  void loadOverride(spec.path, sheetExtensions, async (bytes, ext) => {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'image/' + ext }))
    try {
      const image = new Image()
      image.src = url
      await image.decode()
      const rows = Math.ceil(spec.frames / spec.columns)
      if (image.naturalWidth % spec.columns || image.naturalHeight % rows) throw Error('帧网格未对齐')
      return image
    } finally { URL.revokeObjectURL(url) }
  }).then((image) => { if (image) sheets.set(id, image) })
}

// 统一 100 × 100 画布。半透明墨色与亮边分层，纯白区域保留给命中闪光。
const shards = [8, 67, 123, 186, 243, 307].map((angle) =>
  `<g transform="rotate(${angle} 50 50)"><path class="vfx-shard" fill="var(--light)" d="m49 26 1-9 2 9-2 4Z"/></g>`
).join('')
const inks: Record<VfxId, string> = {
  vfx_slash: '<path fill="var(--ink)" d="M4 85Q25 28 96 13Q44 34 17 77Z"/><path fill="var(--light)" d="M5 84Q38 26 98 13Q40 35 5 84Z"/><path d="M23 83Q49 46 81 37M9 62l14-19" fill="none" stroke="var(--light)" stroke-width="2"/>',
  vfx_magic: '<g fill="none" stroke="var(--ink)" stroke-width="2"><circle cx="50" cy="50" r="43"/><circle cx="50" cy="50" r="37" stroke-dasharray="13 4 2 4"/><path d="m50 10 35 59H15Zm0 80L15 31h70Z"/></g><g fill="var(--light)"><path d="m50 2 3 7-3 7-3-7Zm48 48-7 3-7-3 7-3ZM50 98l-3-7 3-7 3 7ZM2 50l7-3 7 3-7 3Z"/><circle cx="50" cy="50" r="4"/></g>',
  vfx_crit: '<g fill="var(--ink)"><path d="m48 3 8 33 22-21-11 26 31-4-27 18 18 19-30-9-5 31-11-30-26 18 13-26L2 53l29-10-12-25 24 19Z"/></g><path fill="var(--light)" d="m54 12 3 29 26-10-21 20 18 12-25-4-8 25-3-26-27 5 23-14-9-19 16 13Z"/><circle cx="50" cy="50" r="5" fill="white"/>' + shards,
  vfx_buff: '<g fill="var(--light)"><path d="m30 28 3 9 7 3-7 3-3 10-3-10-7-3 7-3Zm38-16 2 7 6 2-6 3-2 7-2-7-6-3 6-2Z"/><circle class="vfx-dew" cx="53" cy="56" r="2.6"/><circle class="vfx-dew" cx="20" cy="65" r="1.8"/><circle class="vfx-dew" cx="75" cy="53" r="1.4"/></g><g fill="none" stroke="var(--ink)" stroke-width="2.6" stroke-linecap="round"><path d="M27 90q-8-15 0-32m23 29q-5-19 4-44m16 33q8-14 5-27"/></g>',
}

interface Placement { x: string; y: string; width: string; fixed?: boolean }

export function playVfx(id: VfxId, host: HTMLElement, at: Placement, beat = 1) {
  const spec = vfxAssets[id]
  const duration = spec.frames / spec.fps * 1000 * beat
  const root = document.createElement('span')
  root.className = 'game-vfx ' + id
  root.setAttribute('aria-hidden', 'true')
  Object.assign(root.style, { left: at.x, top: at.y, width: at.width, position: at.fixed ? 'fixed' : 'absolute' })
  root.style.setProperty('--ink', spec.ink)
  root.style.setProperty('--light', spec.light)
  root.style.setProperty('--vfx-time', duration + 'ms')
  host.append(root)
  const image = sheets.get(id)
  if (image) {
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth / spec.columns
    canvas.height = image.naturalHeight / Math.ceil(spec.frames / spec.columns)
    const ctx = canvas.getContext('2d')
    if (ctx) {
      root.append(canvas)
      const pose = host.closest('.bod')?.closest('.unit')
      let previous = performance.now()
      let elapsed = 0
      let lastFrame = -1
      const tick = (now: number) => {
        if (!pose?.classList.contains('hitstop')) elapsed += Math.max(0, now - previous)
        previous = now
        const frame = Math.floor(elapsed * spec.fps / (1000 * beat))
        if (!root.isConnected || frame >= spec.frames) return root.remove()
        if (frame !== lastFrame) {
          const w = canvas.width, h = canvas.height
          ctx.clearRect(0, 0, w, h)
          ctx.drawImage(image, (frame % spec.columns) * w, Math.floor(frame / spec.columns) * h, w, h, 0, 0, w, h)
          lastFrame = frame
        }
        requestAnimationFrame(tick)
      }
      tick(previous)
      return
    }
  }
  root.innerHTML = '<svg viewBox="0 0 100 100">' + inks[id] + '</svg>'
  // 同一击可能立即关闭 dialog，浏览器会取消尚未开始的 CSS 动画。
  window.setTimeout(() => root.remove(), duration + 32)
  root.addEventListener('animationend', (event) => {
    if (event.target === root.firstElementChild) root.remove()
  })
}
