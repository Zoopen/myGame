// 分部位染色（原型）：按色相、色度、明度把立绘像素柔性分到几个部位，再逐部位改色。
// 正式美术应直接提供分层或蒙版；这里用颜色规则加少量保护区域近似，验证手感。

export type Range = readonly [number, number];

export interface DyePart {
  id: string;
  name: string;
  /** 色相范围（度），可跨 0°，如 [340, 20]。 */
  hue: Range;
  /** 色度（max − min，0–1）范围。 */
  chroma: Range;
  /** HSL 明度（0–1）范围。 */
  light: Range;
  /** 部位原本的主色相，改色时保留各像素相对它的偏移，留住明暗与笔触。 */
  baseHue: number;
  /** 部位的平均饱和度与明度（HSL，0–1），用来在色板上显示染出来的真实颜色。 */
  sample?: { sat: number; light: number };
}

/** 保护区域：相对图片宽高的椭圆，区域内不染（眼睛、铃铛等与毛色撞色的小部件）。 */
export interface Protect {
  x: number;
  y: number;
  rx: number;
  ry: number;
}

export interface DyeSpec {
  parts: readonly DyePart[];
  protect?: readonly Protect[];
  /** 柔化宽度：色相（度）、色度、明度。 */
  feather?: { hue: number; chroma: number; light: number };
}

/** 一个部位的染色：目标色相（度）、饱和度与明度倍率（百分数）。 */
export interface PartColor {
  hue: number;
  sat: number;
  light: number;
}

export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

const smooth = (edge0: number, edge1: number, x: number) => {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/** x 落在 [lo, hi] 内的柔性程度，边缘向外各柔化 f。 */
function within(x: number, [lo, hi]: Range, f: number) {
  return smooth(lo - f, lo + f, x) * (1 - smooth(hi - f, hi + f, x));
}

/** 色相环上的柔性区间判断，支持跨 0°。 */
function withinHue(h: number, [from, to]: Range, f: number) {
  const span = (to - from + 360) % 360;
  const mid = (from + span / 2) % 360;
  const dist = Math.abs(((h - mid + 540) % 360) - 180);
  return 1 - smooth(span / 2 - f, span / 2 + f, dist);
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return [h, s, l];
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60
      ? [c, x, 0]
      : h < 120
        ? [x, c, 0]
        : h < 180
          ? [0, c, x]
          : h < 240
            ? [0, x, c]
            : h < 300
              ? [x, 0, c]
              : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

/** 每个部位一张权重图（0–1），同一像素各部位权重之和不超过 1。 */
export function classify(pixels: Pixels, spec: DyeSpec): Float32Array[] {
  const { data, width, height } = pixels;
  const f = spec.feather ?? { hue: 4, chroma: 0.05, light: 0.05 };
  const weights = spec.parts.map(() => new Float32Array(width * height));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const a = data[i * 4 + 3];
      if (a < 8) continue;
      let guard = 1;
      for (const p of spec.protect ?? []) {
        const dx = ((x + 0.5) / width - p.x) / p.rx;
        const dy = ((y + 0.5) / height - p.y) / p.ry;
        guard = Math.min(guard, smooth(0.75, 1.1, Math.sqrt(dx * dx + dy * dy)));
      }
      if (guard === 0) continue;
      const r = data[i * 4];
      const g = data[i * 4 + 1];
      const b = data[i * 4 + 2];
      const [h, , l] = rgbToHsl(r, g, b);
      const chroma = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
      let total = 0;
      const raw = spec.parts.map((part) => {
        const w =
          withinHue(h, part.hue, f.hue) *
          within(chroma, part.chroma, f.chroma) *
          within(l, part.light, f.light);
        total += w;
        return w;
      });
      const scale = guard / Math.max(1, total);
      raw.forEach((w, k) => (weights[k][i] = w * scale));
    }
  }
  return weights;
}

/** 按部位改色。未选颜色的部位保持原样。返回新的像素数组。 */
export function recolor(
  pixels: Pixels,
  spec: DyeSpec,
  weights: readonly Float32Array[],
  colors: Readonly<Record<string, PartColor | undefined>>,
): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(pixels.data);
  const active = spec.parts
    .map((part, k) => ({ part, k, color: colors[part.id] }))
    .filter((e): e is { part: DyePart; k: number; color: PartColor } => !!e.color);
  if (!active.length) return out;
  const n = pixels.width * pixels.height;
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (const { k } of active) sum += weights[k][i];
    if (sum <= 0) continue;
    const r = out[i * 4];
    const g = out[i * 4 + 1];
    const b = out[i * 4 + 2];
    const [h, s, l] = rgbToHsl(r, g, b);
    let nr = r * (1 - sum);
    let ng = g * (1 - sum);
    let nb = b * (1 - sum);
    for (const { part, k, color } of active) {
      const w = weights[k][i];
      if (w <= 0) continue;
      const [cr, cg, cb] = hslToRgb(
        color.hue + (h - part.baseHue),
        Math.min(1, (s * color.sat) / 100),
        Math.min(1, (l * color.light) / 100),
      );
      nr += cr * w;
      ng += cg * w;
      nb += cb * w;
    }
    out[i * 4] = nr;
    out[i * 4 + 1] = ng;
    out[i * 4 + 2] = nb;
  }
  return out;
}
