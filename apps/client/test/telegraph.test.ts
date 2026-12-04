import { describe, expect, it } from 'vitest';
import { createBattle } from '@wanlinglu/battle-core';
import { createStageSetup, loadTables } from '@wanlinglu/data';
import { bossTelegraphs } from '../src/telegraph.ts';

const tables = loadTables();

describe('M1.5 首领蓄势提示', () => {
  it('狼王扑咬就绪时提示，冷却中或阵亡时不提示', () => {
    const state = createBattle(createStageSetup(tables, '1-3'), 1);
    expect(bossTelegraphs(state, tables)).toEqual([
      { unitId: 'enemy_0', name: '苍岩狼王', skill: '扑咬' },
    ]);
    state.units[2].cooldowns.bite = 1;
    expect(bossTelegraphs(state, tables)).toEqual([]);
    state.units[2].cooldowns.bite = 0;
    state.units[2].alive = false;
    expect(bossTelegraphs(state, tables)).toEqual([]);
  });

  it('普通敌人即使技能就绪也不提示', () => {
    const state = createBattle(createStageSetup(tables, '1-2'), 1);
    expect(bossTelegraphs(state, tables)).toEqual([]);
  });
});
