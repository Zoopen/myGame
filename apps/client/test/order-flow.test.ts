import { describe, expect, it } from 'vitest';
import { createBattle } from '@wanlinglu/battle-core';
import { createStageSetup, loadTables } from '@wanlinglu/data';
import { OrderFlow } from '../src/order-flow.ts';

const tables = loadTables();
const scene = (stage = '1-1') => createBattle(createStageSetup(tables, stage), 7);

describe('逐个角色下令', () => {
  it('按槽位依次下令：点敌人即普攻，全部下完后给出完整指令', () => {
    const flow = new OrderFlow(scene(), tables);
    expect(flow.current?.actor.id).toBe('player_0');
    expect(flow.targets()).toEqual(['enemy_0', 'enemy_1']);
    expect(flow.pick('enemy_1')).toBe(true);
    expect(flow.current?.actor.id).toBe('player_1');
    expect(flow.choose('flame_claw')).toBe(true);
    expect(flow.awaiting?.id).toBe('flame_claw');
    expect(flow.pick('enemy_0')).toBe(true);
    expect(flow.done).toBe(true);
    expect(flow.commands).toEqual([
      { type: 'attack', actorId: 'player_0', targetId: 'enemy_1' },
      { type: 'skill', actorId: 'player_1', skillId: 'flame_claw', targetId: 'enemy_0' },
    ]);
  });

  it('固定目标的招式（防御、甘露术）选中即完成', () => {
    const flow = new OrderFlow(scene(), tables);
    expect(flow.choose('dew_spell')).toBe(true);
    expect(flow.commands[0]).toEqual({ type: 'skill', actorId: 'player_0', skillId: 'dew_spell' });
    expect(flow.choose('defend')).toBe(true);
    expect(flow.commands[1]).toEqual({ type: 'defend', actorId: 'player_1' });
    expect(flow.done).toBe(true);
  });

  it('不能选不合法的目标或不可用的招式', () => {
    const state = scene('1-2');
    state.units[0].mp = 0;
    const flow = new OrderFlow(state, tables);
    expect(flow.choose('dew_spell')).toBe(false);
    // 1-2 后排的青芽灵受前排保护，近战选不中。
    expect(flow.targets()).not.toContain('enemy_3');
    expect(flow.pick('enemy_3')).toBe(false);
    expect(flow.pick('player_1')).toBe(false);
    expect(flow.index).toBe(0);
  });

  it('撤回：先取消待选目标的招式，再撤回上一个角色', () => {
    const flow = new OrderFlow(scene(), tables);
    flow.pick('enemy_0');
    flow.choose('flame_claw');
    expect(flow.back()).toBe(true);
    expect(flow.awaiting).toBeUndefined();
    expect(flow.index).toBe(1);
    expect(flow.back()).toBe(true);
    expect(flow.index).toBe(0);
    expect(flow.back()).toBe(false);
  });
});
