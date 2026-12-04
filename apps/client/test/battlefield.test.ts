import { describe, expect, it } from 'vitest';
import { eventMarker, pieceScale, slotPosition } from '../src/battlefield.ts';

describe('T10 / 战斗 §2、§11 战场表现', () => {
  it.each([
    [780, 390],
    [340, 330],
    [1280, 500],
  ])('%i × %i 满阵时，各列上方棋子的血条与下方棋子的状态至少间隔 4 像素', (width, height) => {
    const scale = pieceScale(width, height);
    for (const [upper, lower] of [
      [0, 2],
      [2, 1],
      [3, 4],
    ] as const) {
      const upperHpBottom = slotPosition('player', upper, width, height).y + 46 * scale;
      const lowerStatusTop = slotPosition('player', lower, width, height).y - 44 * scale;
      expect(lowerStatusTop - upperHpBottom).toBeGreaterThanOrEqual(4);
    }
  });
  it.each([
    [780, 390],
    [320, 330],
  ])('在 %i × %i 内给双方保留十个独立阵位', (w, h) => {
    const positions = new Set<string>();
    for (const slot of [0, 1, 2, 3, 4] as const) {
      const player = slotPosition('player', slot, w, h);
      const enemy = slotPosition('enemy', slot, w, h);
      expect(player.x + enemy.x).toBeCloseTo(w);
      expect(player.y).toBe(enemy.y);
      expect(player.x).toBeLessThan(w / 2);
      expect(player.x).toBeGreaterThan(20);
      expect(player.y).toBeGreaterThan(40);
      expect(player.y).toBeLessThan(h - 40);
      for (const point of [player, enemy]) positions.add(point.x + '/' + point.y);
      if (slot >= 3) expect(player.x).toBeLessThan(slotPosition('player', 0, w, h).x);
    }
    expect(positions.size).toBe(10);
  });

  it('浮字采用日志中的实际伤害、治疗和吸收量，分别定位到受击者与离场单位', () => {
    const hit = {
      t: 'Damage',
      sourceId: 'attacker',
      targetId: 'target',
      amount: 3,
      absorbed: 80,
      crit: true,
      elem: 'even',
      hpAfter: 7,
    } as const;
    expect(eventMarker(hit)).toMatchObject({ unitId: 'target', text: '暴击 −3' });
    expect(eventMarker({ ...hit, amount: 0 })).toMatchObject({ text: '护盾 80' });
    expect(
      eventMarker({ t: 'Heal', sourceId: 'a', targetId: 'b', amount: 8, hpAfter: 9 }),
    ).toMatchObject({ unitId: 'b', text: '+8' });
    expect(eventMarker({ t: 'Death', unitId: 'b' })).toMatchObject({ unitId: 'b', text: '退场' });
    expect(eventMarker({ t: 'RoundEnd', rngState: 0, round: 1 })).toBeUndefined();
  });
});
