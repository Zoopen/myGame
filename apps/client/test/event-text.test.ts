import { describe, expect, it } from 'vitest';
import { describeEvent, statusName } from '../src/event-text.ts';
import { createBattle } from '@wanlinglu/battle-core';
import type { RoundEvent } from '@wanlinglu/battle-core';
import { createStageSetup, loadTables } from '@wanlinglu/data';

const tables = loadTables();
const state = createBattle(createStageSetup(tables, '1-1'), 42);
const line = (event: RoundEvent) => describeEvent(event, state, tables);

describe('战斗 §11 / T10 战报', () => {
  it('用数据表名称显示技能和单位，同种异兽用阵营和位置区分', () => {
    const attack = (targetId: string): RoundEvent => ({
      t: 'ActionStart',
      actorId: 'player_1',
      cmd: { type: 'skill', actorId: 'player_1', skillId: 'flame_claw', targetId },
    });
    expect(line(attack('enemy_0'))).toBe('九尾狐对青芽灵（敌方1号位）施放焰爪');
    expect(line(attack('enemy_1'))).toBe('九尾狐对青芽灵（敌方2号位）施放焰爪');
  });

  it('分别显示实际伤害、暴击与护盾吸收，治疗只使用日志的实际回复量', () => {
    expect(
      line({
        t: 'Damage',
        sourceId: 'enemy_0',
        targetId: 'player_0',
        amount: 3,
        absorbed: 7,
        crit: true,
        elem: 'even',
        hpAfter: 12,
      }),
    ).toBe('暴击！游历者损失 3 点生命，护盾吸收 7 点伤害');
    expect(
      line({ t: 'Heal', sourceId: 'player_0', targetId: 'player_1', amount: 6, hpAfter: 27 }),
    ).toBe('九尾狐回复 6 点生命');
  });

  it('显示灼烧层数、护盾值和抵抗，跳过后台计数变化', () => {
    const applied = {
      t: 'StatusApplied',
      sourceId: 'enemy_0',
      targetId: 'player_0',
      stacks: 2,
      remaining: 3,
      value: 0,
    } as const;
    expect(line({ ...applied, status: 'burn' })).toBe('游历者受到灼烧（2 层）');
    expect(line({ ...applied, status: 'shield', stacks: 1, value: 7 })).toBe(
      '游历者获得护盾（7 点）',
    );
    expect(line({ t: 'StatusResisted', targetId: 'player_1', status: 'stun' })).toBe(
      '九尾狐抵抗了眩晕',
    );
    expect(
      line({ t: 'CooldownChange', unitId: 'player_0', skillId: 'dew_spell', remaining: 1 }),
    ).toBeUndefined();
    expect(statusName('spd_up')).toBe('速度提升');
  });

  it('第一个死亡事件仅报告该单位阵亡，胜负只由 BattleEnd 事件报告', () => {
    expect(line({ t: 'Death', unitId: 'enemy_0' })).toBe('青芽灵（敌方1号位）阵亡');
    expect(line({ t: 'BattleEnd', round: 3, result: 'player' })).toBe('我方获胜');
    expect(line({ t: 'BattleEnd', round: 3, result: 'enemy' })).toBe('敌方获胜');
    expect(line({ t: 'BattleEnd', round: 30, result: 'draw' })).toBe('平局');
  });
});
