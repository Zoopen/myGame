import { describe, expect, it } from 'vitest';
import { createBattle, resolveRound } from '@wanlinglu/battle-core';
import type { BattleState, UnitSetup } from '@wanlinglu/battle-core';
import { createStageSetup, loadTables } from '@wanlinglu/data';
import { getRoundChoices } from '../src/commands.ts';

const tables = loadTables();
const stage = createStageSetup(tables, '1-2');
const battle = (player: readonly UnitSetup[] = stage.player) =>
  createBattle({ ...stage, player }, 42);
function action(state: BattleState, actorId: string, id: string) {
  const row = getRoundChoices(state, tables).find((entry) => entry.actor.id === actorId)!;
  return row.actions.find((choice) => choice.id === id)!;
}

describe('T11 / 战斗 §3、§5、§8–10 回合指令', () => {
  it('只为存活的手动我方单位准备一组指令，并在战斗结束后关闭选择', () => {
    const state = battle();
    state.units.reverse();
    expect(getRoundChoices(state, tables).map((entry) => entry.actor.id)).toEqual([
      'player_0',
      'player_1',
    ]);
    const hero = state.units.find((u) => u.id === 'player_0')!;
    hero.alive = false;
    expect(getRoundChoices(state, tables).map((entry) => entry.actor.id)).toEqual(['player_1']);
    hero.alive = true;
    hero.ai = 'auto';
    expect(getRoundChoices(state, tables).map((entry) => entry.actor.id)).toEqual(['player_1']);
    expect(getRoundChoices({ ...state, result: 'draw' }, tables)).toEqual([]);
  });

  it('普攻和焰爪遵守前排保护，前排被清空后才可选中后排', () => {
    const state = battle();
    for (const id of ['basic_attack', 'flame_claw']) {
      const choice = action(state, 'player_1', id);
      expect(choice.commands.map((cmd) => 'targetId' in cmd && cmd.targetId)).toEqual([
        'enemy_0',
        'enemy_1',
      ]);
    }
    state.units.find((u) => u.id === 'enemy_0')!.alive = false;
    expect(action(state, 'player_1', 'basic_attack').commands).toEqual([
      { type: 'attack', actorId: 'player_1', targetId: 'enemy_1' },
    ]);
    state.units.find((u) => u.id === 'enemy_1')!.alive = false;
    expect(action(state, 'player_1', 'flame_claw').commands).toEqual([
      { type: 'skill', actorId: 'player_1', skillId: 'flame_claw', targetId: 'enemy_3' },
    ]);
  });

  it('远程单体可指定后排，自身、敌全体和友全体只提交技能', () => {
    const state = battle([
      { species: 'xuangui', level: 1, slot: 0 },
      { species: 'bifang', level: 1, slot: 1 },
      { species: 'lushu', level: 1, slot: 2 },
    ]);
    expect(action(state, 'player_0', 'water_bullet').commands.at(-1)).toEqual({
      type: 'skill',
      actorId: 'player_0',
      skillId: 'water_bullet',
      targetId: 'enemy_3',
    });
    for (const [actorId, skillId] of [
      ['player_0', 'shell_guard'],
      ['player_1', 'bifang_flame'],
      ['player_2', 'lu_song'],
    ]) {
      expect(action(state, actorId, skillId).commands).toEqual([
        { type: 'skill', actorId, skillId },
      ]);
    }
  });

  it('防御与甘露术交给核心结算，甘露术按行动时的目标生效并在下回合显示冷却', () => {
    const state = battle();
    const heal = action(state, 'player_0', 'dew_spell').commands;
    const defend = action(state, 'player_1', 'defend').commands;
    expect(heal).toEqual([{ type: 'skill', actorId: 'player_0', skillId: 'dew_spell' }]);
    expect(defend).toEqual([{ type: 'defend', actorId: 'player_1' }]);
    const next = resolveRound(state, [...heal, ...defend]);
    expect(next.events).toContainEqual(expect.objectContaining({ t: 'Heal' }));
    expect(next.events).toContainEqual({ t: 'ActionStart', actorId: 'player_1', cmd: defend[0] });
    const onCooldown = action(next.state, 'player_0', 'dew_spell');
    expect(onCooldown.commands).toEqual([]);
    expect(onCooldown.detail).toContain('冷却');
    state.units.find((u) => u.id === 'player_0')!.mp = 7;
    const noMp = action(state, 'player_0', 'dew_spell');
    expect(noMp.commands).toEqual([]);
    expect(noMp.detail).toContain('灵力不足');
  });

  it('友方单体可选自身与存活友军，排除阵亡友军和敌人', () => {
    const state = battle([
      { species: 'hero_wayfarer', level: 1, slot: 0 },
      { species: 'jiuweihu', level: 1, slot: 1 },
      { species: 'xuangui', level: 1, slot: 2 },
    ]);
    state.rules!.skills!.find((s) => s.id === 'dew_spell')!.target = 'allySingle';
    state.units.find((u) => u.id === 'player_1')!.alive = false;
    expect(
      action(state, 'player_0', 'dew_spell').commands.map(
        (cmd) => 'targetId' in cmd && cmd.targetId,
      ),
    ).toEqual(['player_0', 'player_2']);
  });
});
