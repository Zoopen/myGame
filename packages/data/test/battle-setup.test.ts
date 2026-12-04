import { describe, expect, it } from 'vitest';
import { createBattle } from '@wanlinglu/battle-core';
import { createStageSetup, loadTables } from '../src/index.ts';

const tables = loadTables();

describe('battle-spec §1–4、data-spec §2、§8 建战', () => {
  it.each([
    ['1-1', ['qingya_ling', 'qingya_ling'], [0, 1]],
    ['1-2', ['chisan_gu', 'qingya_ling', 'qingya_ling'], [0, 1, 3]],
    ['1-3', ['cangyan_wolf_king', 'qingya_ling'], [0, 3]],
  ] as const)('从正式配置建立 %s，保留阵营、等级和槽位', (stage, species, slots) => {
    const state = createBattle(createStageSetup(tables, stage), 0xffffffff);
    const player = state.units.filter((unit) => unit.side === 'player');
    const enemy = state.units.filter((unit) => unit.side === 'enemy');
    expect(player.map((unit) => [unit.species, unit.slot, unit.ai])).toEqual([
      ['hero_wayfarer', 0, 'manual'],
      ['jiuweihu', 1, 'manual'],
    ]);
    expect(enemy.map((unit) => unit.species)).toEqual(species);
    expect(enemy.map((unit) => unit.slot)).toEqual(slots);
    expect(enemy.map((unit) => unit.level)).toEqual(
      tables.stages.find((row) => row.id === stage)!.enemies.map((unit) => unit.level),
    );
    expect(enemy[0].ai).toBe(stage === '1-3' ? 'boss_wolf' : 'basic');
    expect(state.round).toBe(0);
    expect(state.rngState).toBe(0xffffffff);
    expect(JSON.parse(JSON.stringify(state))).toEqual(state);
    expect(new Set(state.units.map((unit) => unit.id)).size).toBe(state.units.length);
    for (const unit of state.units) {
      expect(unit.hp).toBe(unit.stats.maxHp);
      expect(unit.mp).toBe(unit.stats.maxMp);
      expect(unit.alive).toBe(true);
      expect(unit.defending).toBe(false);
      expect(unit.statuses).toEqual([]);
      expect(unit.cooldowns).toEqual(Object.fromEntries(unit.skills.map((skill) => [skill, 0])));
    }
  });

  it('九尾狐八项属性按成长与品质计算，最后一步向下取整', () => {
    const setup = createStageSetup(tables, '1-1');
    const fox = (level: number, quality: string) =>
      createBattle(
        {
          ...setup,
          player: [{ species: 'jiuweihu', level, quality, slot: 0 }],
        },
        0,
      ).units[0];
    expect(fox(5, 'ling').stats).toEqual({
      maxHp: 126,
      maxMp: 38,
      atk: 27,
      matk: 11,
      def: 12,
      mdef: 11,
      spd: 63,
      crit: 8,
    });
    expect(fox(10, 'ling').hp).toBe(171);
    expect(fox(5, 'shen').stats.atk).toBe(33);
    expect(fox(1, 'fan').hp).toBe(81);
    expect(fox(20, 'xian').hp).toBe(287);
  });

  it('相同配置与种子产生独立且相同的状态，排序不改动传入阵容', () => {
    const setup = createStageSetup(tables, '1-3');
    const reordered = {
      ...setup,
      enemy: [...setup.enemy].reverse(),
      player: [...setup.player].reverse(),
    };
    const before = JSON.stringify(reordered);
    const one = createBattle(reordered, 42);
    const two = createBattle(setup, 42);
    expect(one).toEqual(two);
    expect(one.units.map((unit) => unit.slot)).toEqual([0, 1, 0, 3]);
    one.units[0].skills.pop();
    one.units[0].cooldowns.basic_attack = 3;
    one.units[0].stats.maxHp = 1;
    expect(two.units[0].skills).toEqual(['basic_attack', 'dew_spell']);
    expect(two.units[0].cooldowns.basic_attack).toBe(0);
    expect(two.units[0].stats.maxHp).toBe(120);
    expect(JSON.stringify(reordered)).toBe(before);
  });

  it('允许 5 对 5，上阵同一物种的不同个体各有独立的技能和冷却', () => {
    const setup = createStageSetup(tables, '1-1');
    const team = [0, 1, 2, 3, 4].map((slot) => ({ species: 'jiuweihu', slot, level: 1 }));
    const { units } = createBattle({ ...setup, player: team, enemy: team }, 0);
    expect(units).toHaveLength(10);
    units[0].skills.pop();
    units[0].cooldowns.flame_claw = 2;
    expect(units[1].skills).toEqual(['basic_attack', 'flame_claw']);
    expect(units[1].cooldowns.flame_claw).toBe(0);
  });

  it('玩家与敌人缺省品质时直接使用基础成长', () => {
    const { units } = createBattle(createStageSetup(tables, '1-3'), 0);
    expect(units[0].hp).toBe(120);
    // data-spec §3、§8：狼王 4 级生命 floor((135×10 + 135×3) / 10) = 175。
    expect(units[2].hp).toBe(175);
    expect(units[3].mp).toBe(0);
  });

  it('未知关卡返回明确错误', () => {
    expect(() => createStageSetup(tables, '9-9')).toThrow(/9-9/);
  });

  it('关卡阵容可独立调整，调换物种后玩家使用手动指令', () => {
    const config = loadTables();
    const setup = createStageSetup(config, '1-1');
    setup.enemy[0].level = 3;
    expect(config.stages[0].enemies[0].level).toBe(1);
    const state = createBattle({ ...setup, player: setup.enemy }, 5);
    expect(state.units[0].ai).toBe('manual');
    expect(state.units[2].ai).toBe('basic');
  });

  it.each([
    [{ slot: -1 }, /槽位/],
    [{ slot: 5 }, /槽位/],
    [{ slot: 0.5 }, /槽位/],
    [{ level: 0 }, /等级/],
    [{ level: 21 }, /等级/],
    [{ level: 1.5 }, /等级/],
    [{ species: 'missing_beast' }, /missing_beast/],
    [{ quality: 'missing_quality' }, /missing_quality/],
  ] as const)('拒绝非法单位配置 %o', (change, reason) => {
    const setup = createStageSetup(tables, '1-1');
    expect(() =>
      createBattle({ ...setup, player: [{ ...setup.player[0], ...change }] }, 2),
    ).toThrow(reason);
  });

  it('拒绝空阵容、超过五个单位和同方重叠槽位', () => {
    const setup = createStageSetup(tables, '1-1');
    expect(() => createBattle({ ...setup, enemy: [] }, 0)).toThrow(/阵容/);
    expect(() => createBattle({ ...setup, enemy: Array(6).fill(setup.enemy[0]) }, 0)).toThrow(
      /阵容/,
    );
    expect(() => createBattle({ ...setup, enemy: [setup.enemy[0], setup.enemy[0]] }, 0)).toThrow(
      /槽位/,
    );
  });
});
