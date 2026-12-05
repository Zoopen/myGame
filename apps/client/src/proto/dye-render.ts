// 在浏览器里把分部位染色应用到立绘上，结果缓存为 data URL（Pixi 也能直接加载）。
import { classify, hslToRgb, recolor } from './dye.ts';
import type { PartColor } from './dye.ts';
import { partDyeSpec } from './logic.ts';

interface Prepared {
  pixels: ImageData;
  weights: Float32Array[];
}

const prepared = new Map<string, Promise<Prepared>>();
const results = new Map<string, string>();
const MAX_RESULTS = 40;

export function hasParts(
  parts: Record<string, PartColor> | undefined,
): parts is Record<string, PartColor> {
  return !!parts && Object.keys(parts).length > 0;
}

export function dyeKey(species: string, parts: Record<string, PartColor>) {
  const spec = partDyeSpec(species);
  const ordered = (spec?.parts ?? []).map((p) => {
    const c = parts[p.id];
    return c ? `${c.hue},${c.sat},${c.light}` : '-';
  });
  return species + '|' + ordered.join('|');
}

function prepare(species: string, url: string) {
  let job = prepared.get(species);
  if (!job) {
    job = (async () => {
      const img = new Image();
      img.src = url;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(img, 0, 0);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      return { pixels, weights: classify(pixels, partDyeSpec(species)!) };
    })();
    prepared.set(species, job);
  }
  return job;
}

export function cachedDye(species: string, parts: Record<string, PartColor>) {
  return results.get(dyeKey(species, parts));
}

/** 生成染色后的立绘；同一组颜色只计算一次。 */
export async function dyeImage(species: string, url: string, parts: Record<string, PartColor>) {
  const key = dyeKey(species, parts);
  const hit = results.get(key);
  if (hit) return hit;
  const { pixels, weights } = await prepare(species, url);
  const data = recolor(pixels, partDyeSpec(species)!, weights, parts);
  const canvas = document.createElement('canvas');
  canvas.width = pixels.width;
  canvas.height = pixels.height;
  canvas.getContext('2d')!.putImageData(new ImageData(data, pixels.width, pixels.height), 0, 0);
  const out = canvas.toDataURL('image/png');
  results.set(key, out);
  if (results.size > MAX_RESULTS) results.delete(results.keys().next().value!);
  return out;
}

/** 色板圆点：把部位的平均颜色按同一公式改色，点哪个颜色宠物就是哪个颜色。 */
export function swatchColor(c: PartColor, sample = { sat: 0.6, light: 0.5 }) {
  const [r, g, b] = hslToRgb(
    c.hue,
    Math.min(1, (sample.sat * c.sat) / 100),
    Math.min(1, (sample.light * c.light) / 100),
  );
  return `rgb(${r} ${g} ${b})`;
}
