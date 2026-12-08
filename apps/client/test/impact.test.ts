import { describe, expect, it } from 'vitest';
import { createBattle } from '@wanlinglu/battle-core';
import type { RoundEvent } from '@wanlinglu/battle-core';
import { createStageSetup, loadTables } from '@wanlinglu/data';
import { createCueReader, impactTiming } from '../src/impact.ts';

const tables = loadTables();
const normal = createBattle(createStageSetup(tables, '1-1'), 42);
const bossStage = createBattle(createStageSetup(tables, '1-3'), 42);

const act = (actorId: string, skillId?: string): RoundEvent => ({
  t: 'ActionStart',
  actorId,
  cmd: skillId
    ? { type: 'skill', actorId, skillId, targetId: 'enemy_0' }
    : { type: 'attack', actorId, targetId: 'enemy_0' },
});
const damage = (sourceId: string, extra: Partial<Extract<RoundEvent, { t: 'Damage' }>> = {}) =>
  ({
    t: 'Damage',
    sourceId,
    targetId: 'enemy_0',
    amount: 9,
    absorbed: 0,
    crit: false,
    elem: 'even',
    hpAfter: 20,
    ...extra,
  }) as RoundEvent;

describe('客户端打击反馈（移植自原型，见 docs/reference/game-01）', () => {
  it('物攻命中：打击音、刀光，攻受双方顿帧，不震屏', () => {
    const read = createCueReader(tables);
    expect(read(act('player_1', 'flame_claw'), normal)).toBeUndefined();
    expect(read(damage('player_1'), normal)).toEqual({
      sound: 'sfx_hit',
      pitch: 1,
      vfx: 'slash',
      rhythm: 'impact',
      unitId: 'enemy_0',
      sourceId: 'player_1',
    });
  });

  it('法术起手亮法阵，命中用法术音；下一次普攻恢复物攻反馈', () => {
    const read = createCueReader(tables);
    expect(read(act('player_1', 'water_bullet'), normal)).toMatchObject({
      sound: 'sfx_magic',
      vfx: 'magic',
      unitId: 'player_1',
      rhythm: 'accent',
    });
    expect(read(damage('player_1'), normal)).toMatchObject({ sound: 'sfx_magic', vfx: 'magic' });
    read(act('player_1'), normal);
    expect(read(damage('player_1'), normal)).toMatchObject({ sound: 'sfx_hit', vfx: 'slash' });
  });

  it('回合结束后清空招式记忆，持续伤害按物攻处理', () => {
    const read = createCueReader(tables);
    read(act('player_1', 'water_bullet'), normal);
    read({ t: 'RoundEnd', round: 1, rngState: 0 }, normal);
    expect(read(damage('player_1'), normal)).toMatchObject({ sound: 'sfx_hit' });
  });

  it('暴击：低沉暴击音、星芒并震屏', () => {
    const read = createCueReader(tables);
    expect(read(damage('player_1', { crit: true }), normal)).toMatchObject({
      sound: 'sfx_crit',
      pitch: impactTiming.criticalPitch,
      vfx: 'crit',
      rhythm: 'heavy',
    });
  });

  it('首领出手的普通命中也震屏', () => {
    const read = createCueReader(tables);
    const boss = bossStage.units.find((u) => u.species === 'cangyan_wolf_king')!;
    expect(read(damage(boss.id), bossStage)).toMatchObject({ rhythm: 'heavy', sound: 'sfx_hit' });
  });

  it('护盾全额吸收：仍有命中节奏，特效换成护体灵光', () => {
    const read = createCueReader(tables);
    expect(read(damage('enemy_0', { amount: 0, absorbed: 6 }), normal)).toMatchObject({
      vfx: 'buff',
      rhythm: 'impact',
    });
  });

  it('治疗、获得状态与胜利各有提示，失败与记账事件不出声', () => {
    const read = createCueReader(tables);
    expect(
      read(
        { t: 'Heal', sourceId: 'player_0', targetId: 'player_1', amount: 6, hpAfter: 27 },
        normal,
      ),
    ).toMatchObject({ sound: 'sfx_heal', unitId: 'player_1' });
    expect(
      read(
        {
          t: 'StatusApplied',
          targetId: 'player_1',
          status: 'shield',
          remaining: 2,
          stacks: 1,
          sourceId: 'player_1',
          value: 10,
        },
        normal,
      ),
    ).toMatchObject({ sound: 'sfx_magic', vfx: 'buff' });
    expect(read({ t: 'BattleEnd', round: 3, result: 'player' }, normal)).toMatchObject({
      sound: 'sfx_success',
    });
    expect(read({ t: 'BattleEnd', round: 3, result: 'enemy' }, normal)).toBeUndefined();
    expect(
      read({ t: 'MpChange', unitId: 'player_1', delta: -4, mpAfter: 10 }, normal),
    ).toBeUndefined();
  });
});
