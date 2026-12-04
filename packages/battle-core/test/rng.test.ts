import { describe, expect, it } from 'vitest';
import { createRng } from '../src/index.ts';

describe('architecture §4 mulberry32 确定性与状态恢复', () => {
  it.each([
    [0, [1144304738, 1416247, 958946056, 627933444]],
    [0xffffffff, [3850105811, 813802916, 3073704848, 4054706436]],
  ] as const)('种子 %i 与参考算法的前四个 32 位输出一致', (seed, expected) => {
    const rng = createRng(seed);
    expect(expected.map(() => rng.next() * 0x100000000)).toEqual(expected);
  });

  it('JSON 往返后可以从中途续抽，同种子新建的序列也一致', () => {
    const first = createRng(42);
    const second = createRng(42);
    for (let i = 0; i < 11; i++) expect(first.next()).toBe(second.next());
    const resumed = createRng(JSON.parse(JSON.stringify(first.state)));
    expect(first.state).not.toBe(42);
    for (let i = 0; i < 64; i++) {
      const value = first.next();
      expect(resumed.next()).toBe(value);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
    expect(resumed.state).toBe(first.state);
  });

  it.each([-1, 0x100000000, 3.5, NaN, Infinity])('拒绝无效种子 %s', (seed) => {
    expect(() => createRng(seed)).toThrow(RangeError);
  });
});
