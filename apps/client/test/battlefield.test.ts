import { describe, expect, it } from 'vitest';
import { eventMarker, pieceScale, slotPosition } from '../src/battlefield.ts';

describe('T10 / 战斗 §2、§11 战场表现', () => {
  it.each([
    [1180, 664],
    [780, 439],
    [360, 270],
  ])('%i × %i 给双方保留十个镜像对称的独立阵位，全部落在下半场地面', (w, h) => {
    const positions = new Set<string>();
    for (const slot of [0, 1, 2, 3, 4] as const) {
      const player = slotPosition('player', slot, w, h);
      const enemy = slotPosition('enemy', slot, w, h);
      expect(player.x + enemy.x).toBeCloseTo(w);
      expect(player.y).toBe(enemy.y);
      expect(player.x).toBeLessThan(w / 2);
      expect(player.x).toBeGreaterThan(w * 0.1);
      expect(player.y).toBeGreaterThan(h * 0.55);
      expect(player.y).toBeLessThan(h * 0.92);
      for (const point of [player, enemy]) positions.add(point.x + '/' + point.y);
    }
    expect(positions.size).toBe(10);
  });

  it('前排比后排更靠近中线；纵深越大越靠下', () => {
    const at = (slot: 0 | 1 | 2 | 3 | 4) => slotPosition('player', slot, 1000, 600);
    for (const front of [0, 1, 2] as const)
      for (const back of [3, 4] as const) expect(at(front).x).toBeGreaterThan(at(back).x);
    const byDepth = ([0, 3, 2, 4, 1] as const).map((slot) => at(slot));
    for (let i = 1; i < byDepth.length; i++) {
      expect(byDepth[i].depth).toBeGreaterThan(byDepth[i - 1].depth);
      expect(byDepth[i].y).toBeGreaterThan(byDepth[i - 1].y);
    }
  });

  it('棋子缩放随画面变化并限制在可读范围内', () => {
    expect(pieceScale(200, 150)).toBe(0.45);
    expect(pieceScale(4000, 3000)).toBe(1.35);
    expect(pieceScale(820, 470)).toBeCloseTo(1);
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
    expect(eventMarker({ t: 'ActionSkipped', actorId: 'b', reason: 'stun' })).toMatchObject({
      text: '眩晕',
    });
    expect(eventMarker({ t: 'ActionSkipped', actorId: 'b', reason: 'dead' })).toBeUndefined();
    expect(eventMarker({ t: 'CommandFallback', actorId: 'b' })).toMatchObject({ text: '改用普攻' });
    expect(eventMarker({ t: 'RoundEnd', rngState: 0, round: 1 })).toBeUndefined();
  });
});
