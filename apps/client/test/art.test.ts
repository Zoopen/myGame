import { describe, expect, it } from 'vitest';
import { emptyArt, parseManifest } from '../src/art.ts';

const base = 'http://localhost/game/art-local/';

describe('本地美术包清单', () => {
  it('把相对路径解析到美术包目录，缺省朝向为右', () => {
    const art = parseManifest(
      {
        units: {
          jiuweihu: { src: 'units/jiuweihu.webp', facing: 'right' },
          hero_wayfarer: { src: 'units/hero_wayfarer.webp', facing: 'left' },
          xuangui: { src: 'units/xuangui.webp' },
        },
        scenes: { '1-1': { src: 'scenes/1-1.webp' } },
      },
      base,
    );
    expect(art.units.get('jiuweihu')).toEqual({
      url: base + 'units/jiuweihu.webp',
      facing: 'right',
    });
    expect(art.units.get('hero_wayfarer')?.facing).toBe('left');
    expect(art.units.get('xuangui')?.facing).toBe('right');
    expect(art.scenes.get('1-1')).toBe(base + 'scenes/1-1.webp');
  });

  it.each([null, 'index.html', 42, []])('清单无效时 %j 视为没有美术包', (value) => {
    expect(parseManifest(value, base)).toEqual(emptyArt);
  });

  it('跳过缺少 src 的条目', () => {
    const art = parseManifest({ units: { a: {}, b: { src: 3 } }, scenes: { x: null } }, base);
    expect(art.units.size).toBe(0);
    expect(art.scenes.size).toBe(0);
  });
});
