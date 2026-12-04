import { describe, expect, it } from 'vitest';
import { createBattle } from '@wanlinglu/battle-core';
import { createStageSetup, loadTables } from '@wanlinglu/data';
import { smartCommands } from '../src/smart.ts';

const tables = loadTables();

// 游历者 player_0、九尾狐 player_1 对阵 1-1 的两只青芽灵 enemy_0、enemy_1。
function scene() {
  return createBattle(createStageSetup(tables, '1-1'), 42);
}

function orderOf(state: ReturnType<typeof scene>, actorId: string) {
  return smartCommands(state).find((cmd) => cmd.actorId === actorId);
}

describe('M1.5 聪明玩家策略：治疗', () => {
  it('有友方生命比例低于 500‰ 时施放第一个可用治疗技能', () => {
    const state = scene();
    const fox = state.units[1];
    fox.hp = Math.floor(fox.stats.maxHp / 2) - 1;
    expect(orderOf(state, 'player_0')).toEqual({
      type: 'skill',
      actorId: 'player_0',
      skillId: 'dew_spell',
    });
  });

  it('全员不低于 500‰、或治疗不可用时不治疗', () => {
    const state = scene();
    const fox = state.units[1];
    expect(fox.stats.maxHp).toBe(90);
    fox.hp = 45;
    expect(orderOf(state, 'player_0')).toMatchObject({ type: 'attack' });
    fox.hp = 1;
    state.units[0].cooldowns.dew_spell = 1;
    expect(orderOf(state, 'player_0')).toMatchObject({ type: 'attack' });
  });
});

describe('M1.5 聪明玩家策略：防御', () => {
  // 治疗优先于防御；以下场景让甘露术处于冷却，单独检验防御条件。
  function scene() {
    const state = createBattle(createStageSetup(tables, '1-1'), 42);
    state.units[0].cooldowns.dew_spell = 1;
    return state;
  }

  it('本回合威胁不小于当前生命时防御', () => {
    const state = scene();
    state.units[0].hp = 1;
    expect(orderOf(state, 'player_0')).toEqual({ type: 'defend', actorId: 'player_0' });
  });

  it('只剩自己时不防御，继续进攻', () => {
    const state = scene();
    state.units[0].hp = 1;
    state.units[1].hp = 0;
    state.units[1].alive = false;
    expect(orderOf(state, 'player_0')).toMatchObject({ type: 'attack' });
  });

  it('威胁计入当前护盾：护盾足以吸收时不防御', () => {
    const state = scene();
    const hero = state.units[0];
    hero.hp = 1;
    hero.statuses = [{ id: 'shield', value: 500, stacks: 1, remaining: 2, sourceId: hero.id }];
    expect(orderOf(state, 'player_0')).toMatchObject({ type: 'attack' });
  });

  it('只有能合法选中自己的敌人计入威胁：后排单位不受近战敌人威胁', () => {
    const state = createBattle(
      {
        ...createStageSetup(tables, '1-1'),
        player: [
          { species: 'hero_wayfarer', level: 1, slot: 0 },
          { species: 'jiuweihu', level: 1, slot: 3, quality: 'ling' },
        ],
      },
      42,
    );
    state.units[0].cooldowns.dew_spell = 1;
    state.units[1].hp = 1;
    // 九尾狐只剩 1 血，但在后排：游历者在前排时，近战的青芽灵选不中它，威胁为 0。
    expect(orderOf(state, 'player_3')).toMatchObject({ type: 'skill', skillId: 'flame_claw' });
  });
});

describe('M1.5 聪明玩家策略：攻击', () => {
  it('使用威力最高的可用攻击技能，打合法目标中生命最低者', () => {
    const state = scene();
    state.units[3].hp = 5;
    expect(orderOf(state, 'player_1')).toEqual({
      type: 'skill',
      actorId: 'player_1',
      skillId: 'flame_claw',
      targetId: 'enemy_1',
    });
    expect(orderOf(state, 'player_0')).toEqual({
      type: 'attack',
      actorId: 'player_0',
      targetId: 'enemy_1',
    });
  });

  it('同生命取槽位小者；技能灵力不足时回退普攻', () => {
    const state = scene();
    state.units[1].mp = 0;
    expect(orderOf(state, 'player_1')).toEqual({
      type: 'attack',
      actorId: 'player_1',
      targetId: 'enemy_0',
    });
  });

  it('前排保护：近战只能选前排的最低生命目标', () => {
    const state = createBattle(createStageSetup(tables, '1-2'), 42);
    const back = state.units.find((u) => u.id === 'enemy_3')!;
    back.hp = 1;
    // 后排 enemy_3 只剩 1 血但受保护；前排赤伞菇 55、青芽灵 49，选青芽灵。
    expect(state.units.filter((u) => u.side === 'enemy').map((u) => u.hp)).toEqual([55, 49, 1]);
    expect(orderOf(state, 'player_1')).toMatchObject({ targetId: 'enemy_1' });
  });
});

it('M1.5 聪明玩家策略只读战场：为每个存活的手动单位各出一条指令，不改动状态', () => {
  const state = scene();
  state.units[1].hp = 0;
  state.units[1].alive = false;
  const before = structuredClone(state);
  expect(smartCommands(state).map((cmd) => cmd.actorId)).toEqual(['player_0']);
  expect(state).toEqual(before);
});
