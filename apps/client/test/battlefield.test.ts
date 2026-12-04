import { describe, expect, it } from 'vitest';
import {
  displayHeight,
  eventMarker,
  fieldCenter,
  pieceScale,
  slotPosition,
} from '../src/battlefield.ts';

describe('T10 / 战斗 §2、§11 战场表现', () => {
  it.each([
    [1180, 664],
    [780, 439],
    [360, 270],
  ])('%i × %i 斜角对阵：我方在右下、敌方在左上，十个阵位以场地中心对称', (w, h) => {
    const positions = new Set<string>();
    for (const slot of [0, 1, 2, 3, 4] as const) {
      const player = slotPosition('player', slot, w, h);
      const enemy = slotPosition('enemy', slot, w, h);
      expect(player.x + enemy.x).toBeCloseTo(2 * fieldCenter.x * w);
      expect(player.y + enemy.y).toBeCloseTo(2 * fieldCenter.y * h);
      expect(player.x).toBeGreaterThan(fieldCenter.x * w);
      expect(player.y).toBeGreaterThan(fieldCenter.y * h);
      expect(enemy.x).toBeLessThan(fieldCenter.x * w);
      expect(enemy.y).toBeLessThan(fieldCenter.y * h);
      for (const point of [player, enemy]) {
        expect(point.x).toBeGreaterThan(w * 0.1);
        // 右侧约 12% 留给操作栏。
        expect(point.x).toBeLessThan(w * 0.84);
        // 上方留出名字、血条与蓄势标签的位置。
        expect(point.y).toBeGreaterThan(h * 0.38);
        expect(point.y).toBeLessThan(h * 0.86);
        positions.add(point.x + '/' + point.y);
      }
    }
    expect(positions.size).toBe(10);
  });

  it('前排比后排更靠近场地中心；同一排沿「/」方向排开；越靠下越近、越大', () => {
    const at = (slot: 0 | 1 | 2 | 3 | 4) => slotPosition('player', slot, 1000, 600);
    // 与排垂直方向上离中心的距离（右下为正）。
    const fromCenter = (p: { x: number; y: number }) =>
      p.x / 1000 - fieldCenter.x + 1.25 * (p.y / 600 - fieldCenter.y);
    for (const front of [0, 1, 2] as const)
      for (const back of [3, 4] as const)
        expect(fromCenter(at(front))).toBeLessThan(fromCenter(at(back)));
    // 同排：越往右越靠上。
    expect(at(1).x).toBeLessThan(at(0).x);
    expect(at(0).x).toBeLessThan(at(2).x);
    expect(at(1).y).toBeGreaterThan(at(0).y);
    expect(at(0).y).toBeGreaterThan(at(2).y);
    expect(at(3).x).toBeLessThan(at(4).x);
    expect(at(3).y).toBeGreaterThan(at(4).y);
    const all = ([0, 1, 2, 3, 4] as const).map(at).sort((a, b) => a.y - b.y);
    for (let i = 1; i < all.length; i++) expect(all[i].depth).toBeGreaterThan(all[i - 1].depth);
  });

  it('立绘显示高度：人物高于宠物，首领最大，未知物种按默认高度', () => {
    expect(displayHeight('hero_wayfarer', false)).toBeGreaterThan(displayHeight('jiuweihu', false));
    expect(displayHeight('jiuweihu', false) / displayHeight('hero_wayfarer', false)).toBeCloseTo(
      0.67,
      1,
    );
    expect(displayHeight('cangyan_wolf_king', true)).toBeGreaterThan(
      displayHeight('hero_wayfarer', false),
    );
    expect(displayHeight('unknown', false)).toBeGreaterThan(0);
    expect(displayHeight('unknown', true)).toBeGreaterThan(displayHeight('unknown', false));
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
