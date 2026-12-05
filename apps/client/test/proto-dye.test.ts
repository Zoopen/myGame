import { describe, expect, it } from 'vitest';
import { loadTables } from '@wanlinglu/data';
import { classify, hslToRgb, recolor, rgbToHsl } from '../src/proto/dye.ts';
import type { DyeSpec, Pixels } from '../src/proto/dye.ts';
import { acceptWash, newGame, partDyeSpec, wash } from '../src/proto/logic.ts';
import { swatchColor } from '../src/proto/dye-render.ts';
import { foxSvg } from '../src/proto/vector-fox.ts';

// 一行 4 个像素：橙色毛、奶白毛、绿色饰品、透明。
function strip(): Pixels {
  const rgba = [
    [230, 110, 50, 255],
    [245, 225, 200, 255],
    [90, 160, 110, 255],
    [0, 0, 0, 0],
  ];
  return { data: new Uint8ClampedArray(rgba.flat()), width: 4, height: 1 };
}

const spec: DyeSpec = {
  feather: { hue: 4, chroma: 0.05, light: 0.05 },
  parts: [
    { id: 'fur', name: '主毛', hue: [4, 42], chroma: [0.3, 1], light: [0.3, 0.95], baseHue: 20 },
    { id: 'cream', name: '浅毛', hue: [0, 60], chroma: [0, 0.25], light: [0.55, 1], baseHue: 30 },
    {
      id: 'deco',
      name: '饰品',
      hue: [60, 200],
      chroma: [0.04, 1],
      light: [0.1, 0.95],
      baseHue: 130,
    },
  ],
};

describe('分部位染色原型（docs/proto-growth.md）', () => {
  it('HSL 与 RGB 互转往返一致', () => {
    for (const rgb of [
      [230, 110, 50],
      [245, 225, 200],
      [90, 160, 110],
      [12, 34, 200],
    ] as const) {
      expect(hslToRgb(...rgbToHsl(rgb[0], rgb[1], rgb[2]))).toEqual([...rgb]);
    }
  });

  it('每个像素被分到对应部位，透明像素不属于任何部位', () => {
    const weights = classify(strip(), spec);
    expect(weights.map((w) => Math.round(w[0] * 100) / 100)).toEqual([1, 0, 0]);
    expect(weights.map((w) => Math.round(w[1] * 100) / 100)).toEqual([0, 1, 0]);
    expect(weights.map((w) => Math.round(w[2] * 100) / 100)).toEqual([0, 0, 1]);
    expect(weights.map((w) => w[3])).toEqual([0, 0, 0]);
  });

  it('保护区域内的像素不染', () => {
    const weights = classify(strip(), { ...spec, protect: [{ x: 0.125, y: 0.5, rx: 0.1, ry: 1 }] });
    expect(weights[0][0]).toBe(0);
    expect(weights[1][1]).toBeGreaterThan(0.99);
  });

  it('只改选中部位的颜色，其余像素与透明度不变', () => {
    const pixels = strip();
    const weights = classify(pixels, spec);
    const out = recolor(pixels, spec, weights, { fur: { hue: 220, sat: 100, light: 100 } });
    const [h] = rgbToHsl(out[0], out[1], out[2]);
    expect(Math.round(h)).toBeGreaterThanOrEqual(215);
    expect(Math.round(h)).toBeLessThanOrEqual(225);
    expect([...out.slice(4)]).toEqual([...pixels.data.slice(4)]);
    expect(recolor(pixels, spec, weights, {})).toEqual(pixels.data);
  });

  it('洗练出新变异时换上物种的专属异色', () => {
    const tables = loadTables();
    const save = newGame(21, tables);
    save.items.marrow = 100;
    const fox = save.pets.find((p) => p.species === 'jiuweihu')!;
    const mutant = partDyeSpec('jiuweihu')!.mutant!;
    let result = wash(save, fox.id, tables);
    while (!result.mutant) result = wash(save, fox.id, tables);
    acceptWash(save, fox.id, result);
    expect(fox.parts).toEqual(mutant.colors);
    fox.parts = { fur: { hue: 1, sat: 2, light: 3 } };
    acceptWash(save, fox.id, result);
    expect(fox.parts).toEqual({ fur: { hue: 1, sat: 2, light: 3 } });
  });

  it('矢量九尾狐：各部位主色与色板显示的颜色一致', () => {
    const spec = partDyeSpec('jiuweihu')!;
    const fur = spec.parts.find((p) => p.id === 'fur')!;
    const pick = { hue: 205, sat: 85, light: 105 };
    expect(foxSvg()).toContain(
      `fill="${swatchColor({ hue: fur.baseHue, sat: 100, light: 100 }, fur.sample)}"`,
    );
    const dyed = foxSvg({ fur: pick });
    expect(dyed).toContain(`fill="${swatchColor(pick, fur.sample)}"`);
    expect(dyed.startsWith('<svg')).toBe(true);
  });
});
