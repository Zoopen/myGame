// 可选素材在后台读取；服务器滚动发布或离线时把失败作为空槽位交回播放器。
self.onmessage = async ({ data: { id, url } }: MessageEvent<{ id: number; url: string }>) => {
  let bytes: ArrayBuffer | null = null
  try {
    const response = await fetch(url, {
      headers: { Accept: 'audio/*, image/*' },
      signal: AbortSignal.timeout(6000),
    })
    if (response.ok) bytes = await response.arrayBuffer()
  } catch { /* 网络不可用，使用内置表现。 */ }
  self.postMessage({ id, bytes }, { transfer: bytes ? [bytes] : [] })
}
