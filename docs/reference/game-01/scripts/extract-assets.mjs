import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const html = await readFile(resolve(root, 'legacy/shanhai-lingqi.backup.html'), 'utf8')
const block = html.match(/<style\s+id="painted-textures">([\s\S]*?)<\/style>/)
if (!block) throw new Error('备份缺少 painted-textures')
const assets = new Map()
const css = block[1].replace(/([^{}]+)\{([^{}]*)\}/g, (rule, selector, declarations) => {
  const refs = [...declarations.matchAll(/data:image\/webp;base64,([\w+/=]+)/g)]
  if (!refs.length) return rule
  const match = selector.trim().match(/^(?:(\.casting)\s+)?\.(sprite|scene)-([\w-]+)$/)
  if (!match || refs.length !== 1) throw new Error('无法解析贴图选择器 ' + selector)
  const [, casting, group, id] = match
  const path =
    '/assets/' +
    (group === 'scene' ? 'scenes/scene-' : 'sprites/') +
    id +
    (casting ? '-casting' : '') +
    '.webp'
  const [uri, encoded] = refs[0]
  const bytes = Buffer.from(encoded, 'base64')
  if (
    bytes.toString('base64') !== encoded ||
    bytes.toString('ascii', 0, 4) !== 'RIFF' ||
    bytes.toString('ascii', 8, 12) !== 'WEBP' ||
    bytes.readUInt32LE(4) + 8 !== bytes.length
  ) {
    throw new Error('WebP 数据损坏 ' + path)
  }
  if (assets.has(path)) throw new Error('重复输出 ' + path)
  assets.set(path, bytes)
  return rule.replace(uri, path)
})
if (
  !assets.size ||
  css.includes('data:image') ||
  assets.size !== (block[1].match(/data:image\/webp;base64,/g) || []).length
) {
  throw new Error('存在遗漏的贴图')
}
for (const [path, bytes] of assets) {
  const out = resolve(root, 'public' + path)
  await mkdir(dirname(out), { recursive: true })
  await writeFile(out, bytes)
}
await mkdir(resolve(root, 'src/styles'), { recursive: true })
await writeFile(resolve(root, 'src/styles/textures.css'), css.trim() + '\n')
console.log('已提取 ' + assets.size + ' 张 WebP 并生成 textures.css')
