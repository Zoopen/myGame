// 本地美术包：由 `pnpm art:import` 生成在 public/art-local/，不进入仓库。
// 缺少美术包或个别文件时，战场改用程序绘制的造型，玩法不受影响。

export type Facing = 'left' | 'right';

export interface ArtPack {
  units: ReadonlyMap<string, { url: string; facing: Facing }>;
  scenes: ReadonlyMap<string, string>;
}

export const emptyArt: ArtPack = { units: new Map(), scenes: new Map() };

interface Manifest {
  units?: Record<string, { src?: unknown; facing?: unknown }>;
  scenes?: Record<string, { src?: unknown }>;
}

export function parseManifest(manifest: unknown, base: string): ArtPack {
  if (!manifest || typeof manifest !== 'object') return emptyArt;
  const { units = {}, scenes = {} } = manifest as Manifest;
  const url = (src: string) => new URL(src, base).href;
  const unitArt = new Map<string, { url: string; facing: Facing }>();
  for (const [id, row] of Object.entries(units)) {
    if (typeof row?.src !== 'string') continue;
    unitArt.set(id, { url: url(row.src), facing: row.facing === 'left' ? 'left' : 'right' });
  }
  const sceneArt = new Map<string, string>();
  for (const [id, row] of Object.entries(scenes)) {
    if (typeof row?.src === 'string') sceneArt.set(id, url(row.src));
  }
  return { units: unitArt, scenes: sceneArt };
}

export async function loadArt(): Promise<ArtPack> {
  const base = new URL('art-local/', document.baseURI).href;
  try {
    const response = await fetch(base + 'manifest.json', { cache: 'no-cache' });
    if (!response.ok) return emptyArt;
    // 开发服务器对缺失文件可能回退到 index.html，解析失败即视为没有美术包。
    return parseManifest(JSON.parse(await response.text()), base);
  } catch {
    return emptyArt;
  }
}
