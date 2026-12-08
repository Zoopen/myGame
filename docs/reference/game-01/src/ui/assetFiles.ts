// Vite 在开发和构建时枚举实际文件。空槽位不会产生网络请求。
const files = new Set(Object.keys(import.meta.glob('/public/assets/{audio/*.{wav,ogg,mp3},vfx/*.{webp,png}}'))
  .map((key) => key.slice('/public/'.length)))

let reader: Worker | undefined
let requestId = 0
const pending = new Map<number, (bytes: ArrayBuffer | null) => void>()

function readFile(path: string) {
  if (!reader) {
    reader = new Worker(new URL('./assetReader.worker.ts', import.meta.url), { type: 'module' })
    reader.onmessage = ({ data }: MessageEvent<{ id: number; bytes: ArrayBuffer | null }>) => {
      pending.get(data.id)?.(data.bytes)
      pending.delete(data.id)
      if (!pending.size) {
        reader?.terminate()
        reader = undefined
      }
    }
    reader.onerror = (event) => {
      event.preventDefault()
      for (const resolve of pending.values()) resolve(null)
      pending.clear()
      reader?.terminate()
      reader = undefined
    }
  }
  const url = new URL(import.meta.env.BASE_URL + path, document.baseURI).href
  return new Promise<ArrayBuffer | null>((resolve) => {
    const id = ++requestId
    pending.set(id, resolve)
    reader!.postMessage({ id, url })
  })
}

export async function loadOverride<T>(stem: string, extensions: readonly string[],
  decode: (bytes: ArrayBuffer, extension: string) => Promise<T>) {
  for (const extension of extensions) {
    const path = stem + '.' + extension
    if (!files.has(path)) continue
    try {
      const bytes = await readFile(path)
      if (bytes?.byteLength) return await decode(bytes, extension)
    } catch {
      // 编解码不支持、坏图或已撤下的素材只影响自己的槽位。
    }
  }
}
