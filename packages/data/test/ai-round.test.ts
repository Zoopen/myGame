import { describe, expect, it } from 'vitest';
import { createBattle, createRng, resolveRound } from '@wanlinglu/battle-core';
import type { BattleState, Command } from '@wanlinglu/battle-core';
import { createStageSetup, loadTables } from '../src/index.ts';

const tables = loadTables();
const auto = { autoBattle: true };
const scene = (stage = '1-2', config = tables, seed = 42) =>
  createBattle(createStageSetup(config, stage), seed);
const defend = (actorId: string): Command => ({ type: 'defend', actorId });
const attack = (actorId: string, targetId: string): Command => ({
  type: 'attack',
  actorId,
  targetId,
});
const skill = (actorId: string, skillId: string, targetId: string): Command => ({
  type: 'skill',
  actorId,
  skillId,
  targetId,
});
const manual = (state: BattleState) =>
  state.units.filter((u) => u.side === 'player' && u.alive).map((u) => defend(u.id));

function action(round: ReturnType<typeof resolveRound>, actorId: string) {
  return round.events.filter((e) => e.t === 'ActionStart').find((e) => e.actorId === actorId)?.cmd;
}

describe('battle-spec §3、§9 敌方 AI 与手动指令', () => {
  it('只提交我方指令即可开局，狼王在扑咬冷却期间普攻，青芽灵始终优先前排', () => {
    const start = scene('1-3');
    expect(() => resolveRound(start, [defend('player_0')])).toThrow(/指令.*player_1/);
    const first = resolveRound(start, manual(start));
    expect(action(first, 'enemy_0')).toEqual(skill('enemy_0', 'bite', 'player_0'));
    expect(action(first, 'enemy_3')).toEqual(attack('enemy_3', 'player_0'));
    const second = resolveRound(first.state, manual(first.state));
    expect(action(second, 'enemy_0')).toEqual(attack('enemy_0', 'player_0'));
    // data-spec §5：扑咬冷却 3，第 1、4 回合施放，其间普攻。
    const third = resolveRound(second.state, manual(second.state));
    expect(action(third, 'enemy_0')).toEqual(attack('enemy_0', 'player_0'));
    const fourth = resolveRound(third.state, manual(third.state));
    expect(action(fourth, 'enemy_0')).toEqual(skill('enemy_0', 'bite', 'player_0'));
  });

  it('赤伞菇按回合开始时的伤势决策，冷却中或灵力不足就普攻', () => {
    const start = scene();
    const first = resolveRound(start, [attack('player_0', 'enemy_0'), defend('player_1')]);
    expect(action(first, 'enemy_0')).toEqual(attack('enemy_0', 'player_0'));
    const second = resolveRound(first.state, manual(first.state));
    expect(action(second, 'enemy_0')).toEqual(skill('enemy_0', 'leaf_umbrella', 'enemy_0'));
    expect(second.events).toContainEqual(
      expect.objectContaining({ t: 'Heal', targetId: 'enemy_0' }),
    );
    expect(action(resolveRound(second.state, manual(second.state)), 'enemy_0')).toEqual(
      attack('enemy_0', 'player_0'),
    );
    const poor = structuredClone(first.state);
    poor.units[2].mp = 3;
    const skipped = resolveRound(poor, manual(poor));
    expect(action(skipped, 'enemy_0')).toEqual(attack('enemy_0', 'player_0'));
    expect(skipped.events.some((e) => e.t === 'CommandFallback')).toBe(false);
  });

  it('技能按档案顺序选择，跳过未习得技能，建战后修改表不会改写已有对局', () => {
    const config = loadTables();
    const wolf = config.aiProfiles.find((p) => p.id === 'boss_wolf')!;
    wolf.priorities = [
      { skill: 'flame_claw', target: 'random' },
      { skill: 'basic_attack', target: 'lowestHpPct' },
      { skill: 'bite', target: 'frontFirst' },
    ];
    const start = scene('1-3', config);
    start.units[1].hp = 60;
    wolf.priorities[1].target = 'frontFirst';
    wolf.priorities.reverse();
    const result = resolveRound(start, manual(start));
    expect(action(result, 'enemy_0')).toEqual(attack('enemy_0', 'player_1'));
  });

  it('档案缺失时完整指令仍可结算，需要自动决策才报告缺失的档案', () => {
    const current = scene();
    const orders = current.units.map((u) => defend(u.id));
    const old = { ...current, rules: { ...current.rules, aiProfiles: [] } };
    const explicit = resolveRound(old, orders);
    const expected = resolveRound(current, orders);
    expect(explicit.events).toEqual(expected.events);
    expect(explicit.state.rngState).toBe(expected.state.rngState);
    expect(() => resolveRound(old, manual(old))).toThrow(/AI.*basic/);
    expect(() => resolveRound(old, [], auto)).toThrow(/AI.*auto/);
  });
});

describe('battle-spec §5、§8、§9 玩家自动战斗', () => {
  it.each([35, 36, 37])('生命 %i/90，仅在严格低于四成时治疗', (hp) => {
    const start = scene();
    start.units[1].hp = hp;
    start.units[0].stats.spd = 250;
    const result = resolveRound(start, [], auto);
    expect(action(result, 'player_0')).toEqual(
      hp < 36 ? skill('player_0', 'dew_spell', 'player_1') : attack('player_0', 'enemy_0'),
    );
    expect(action(result, 'player_1')).toMatchObject({ type: 'skill', skillId: 'flame_claw' });
    expect(() => resolveRound(result.state, [])).toThrow(/指令.*player_0/);
  });

  it('自动治疗由存活友方的比例触发，甘露术治疗生命比例最低的友方', () => {
    const start = scene();
    const [hero, fox] = start.units;
    hero.hp = 60;
    fox.stats.maxHp = 300;
    fox.hp = 90;
    hero.stats.spd = 250;
    // 游历者 60/120 为 50%，九尾狐 90/300 为 30%：按比例治疗九尾狐。
    expect(action(resolveRound(start, [], auto), hero.id)).toEqual(
      skill(hero.id, 'dew_spell', fox.id),
    );
    fox.hp = 0;
    fox.alive = false;
    expect(action(resolveRound(start, [], auto), hero.id)).toEqual(attack(hero.id, 'enemy_0'));
  });

  it('多种治疗按技能栏顺序跳过不可用项，可选友方单体时按生命比例选目标', () => {
    const config = loadTables();
    for (const row of config.skills) {
      if (row.kind === 'heal') row.target = 'allySingle';
    }
    const start = scene('1-2', config);
    const originalChoice = config.aiProfiles.find((p) => p.id === 'auto')!.priorities[0].skill;
    if (typeof originalChoice !== 'string') originalChoice.select = 'strongestAttack';
    const [hero, fox] = start.units;
    hero.skills = ['basic_attack', 'leaf_umbrella', 'dew_spell', 'flame_claw'];
    hero.stats.spd = 250;
    hero.hp = 37;
    fox.hp = 28;
    const choose = () => action(resolveRound(start, [], auto), hero.id);
    expect(choose()).toEqual(skill(hero.id, 'leaf_umbrella', hero.id));
    hero.cooldowns.leaf_umbrella = 1;
    expect(choose()).toEqual(skill(hero.id, 'dew_spell', hero.id));
    hero.mp = 4;
    expect(choose()).toEqual(skill(hero.id, 'flame_claw', 'enemy_0'));
  });

  it('按最高可用攻击威力施法，同威力取技能栏靠前者，治疗和护盾不会占用攻击机会', () => {
    const config = loadTables();
    config.skills.find((s) => s.id === 'water_bullet')!.powerPermille = 1250;
    const start = scene('1-3', config);
    const hero = start.units[0];
    hero.stats.spd = 250;
    hero.skills = [
      'basic_attack',
      'shell_guard',
      'dew_spell',
      'bifang_flame',
      'water_bullet',
      'flame_claw',
    ];
    const choose = () => action(resolveRound(start, [], auto), hero.id);
    expect(choose()).toEqual(skill(hero.id, 'water_bullet', 'enemy_0'));
    hero.cooldowns.water_bullet = 1;
    expect(choose()).toEqual(skill(hero.id, 'flame_claw', 'enemy_0'));
    hero.cooldowns.flame_claw = 1;
    expect(choose()).toEqual({ type: 'skill', actorId: hero.id, skillId: 'bifang_flame' });
    start.units[1].hp = 30;
    hero.mp = 7;
    expect(choose()).toEqual(attack(hero.id, 'enemy_0'));
    hero.mp = 8;
    expect(choose()).toEqual(skill(hero.id, 'dew_spell', 'player_1'));
  });

  it('最低比例使用精确分数，同值取较小槽位，近战先过滤受保护后排', () => {
    const start = scene();
    const [hero, , first, second, back] = start.units;
    hero.stats.spd = 250;
    first.hp = 50;
    first.stats.maxHp = 101;
    second.hp = 99;
    second.stats.maxHp = 200;
    back.hp = 1;
    const choose = () => action(resolveRound(start, [], auto), hero.id);
    expect(choose()).toEqual(attack(hero.id, second.id));
    first.stats.maxHp = 100;
    second.stats.maxHp = 198;
    expect(choose()).toEqual(attack(hero.id, first.id));
    hero.skills.push('water_bullet');
    expect(choose()).toEqual(skill(hero.id, 'water_bullet', back.id));
  });

  it('单位自带 auto 档案时也会自行决策，同回合另一只手动单位仍可下令', () => {
    const start = scene('1-1');
    start.units[1].ai = 'auto';
    const result = resolveRound(start, [defend('player_0')]);
    expect(action(result, 'player_0')).toEqual(defend('player_0'));
    expect(action(result, 'player_1')).toEqual(skill('player_1', 'flame_claw', 'enemy_0'));
  });
});

describe('battle-spec §3、§4、§9 决策随机数与重放', () => {
  it.each([false, true])('随机目标在行动顺序前按阵营和槽位抽取，显式覆盖首位 %s', (override) => {
    const config = loadTables();
    for (const profile of config.aiProfiles) {
      profile.priorities = [{ skill: 'shell_guard', target: 'random' }];
      profile.fallbackTarget = 'random';
    }
    const start = scene('1-1', config);
    const rng = createRng(start.rngState);
    const orders = start.units.map((u) => {
      if (override && u.id === 'player_0') return defend(u.id);
      const opponents = start.units.filter((other) => other.side !== u.side);
      return attack(u.id, opponents[Math.floor(rng.next() * opponents.length)].id);
    });
    const expected = resolveRound({ ...start, rngState: rng.state }, orders);
    const shuffled = { ...start, units: start.units.toReversed() };
    const result = resolveRound(shuffled, override ? [defend('player_0')] : [], auto);
    expect(result).toEqual(expected);
  });

  it('群体技能目标固定，random 策略也不为每个受击单位抽数', () => {
    const config = loadTables();
    const profile = config.aiProfiles.find((p) => p.id === 'auto')!;
    profile.priorities = [{ skill: 'bifang_flame', target: 'random' }];
    const setup = createStageSetup(config, '1-2');
    const start = createBattle(
      { ...setup, player: [{ species: 'bifang', slot: 0, level: 1 }] },
      42,
    );
    const enemies = start.units.filter((u) => u.side === 'enemy').map((u) => defend(u.id));
    const expected = resolveRound(start, [
      ...enemies,
      { type: 'skill', actorId: 'player_0', skillId: 'bifang_flame' },
    ]);
    expect(resolveRound(start, enemies, auto)).toEqual(expected);
  });

  it.each([true, false])('前排存活 %s，扑咬对唯一合法目标仍只抽一次', (frontAlive) => {
    const config = loadTables();
    config.aiProfiles.find((p) => p.id === 'boss_wolf')!.priorities[0].target = 'random';
    const setup = createStageSetup(config, '1-3');
    const start = createBattle(
      {
        ...setup,
        player: setup.player.map((u, i) => ({ ...u, slot: i === 0 ? 0 : 3 })),
      },
      42,
    );
    if (!frontAlive) {
      start.units[0].hp = 0;
      start.units[0].alive = false;
    }
    const orders = start.units
      .filter((u) => u.alive && u.id !== 'enemy_0')
      .map((u) => defend(u.id));
    const rng = createRng(start.rngState);
    rng.next();
    const bite = skill('enemy_0', 'bite', frontAlive ? 'player_0' : 'player_3');
    const expected = resolveRound({ ...start, rngState: rng.state }, [...orders, bite]);
    expect(resolveRound(start, orders)).toEqual(expected);
  });

  it.each(['1-1', '1-2', '1-3'])(
    '正式关卡 %s 使用初始队伍全自动打到结束，逐回合恢复完全一致',
    (stage) => {
      let live = scene(stage);
      let saved = scene(stage);
      for (let i = 0; i < 30 && !live.result; i++) {
        const before = structuredClone(live);
        const next = resolveRound(live, [], auto);
        const restored = resolveRound(JSON.parse(JSON.stringify(saved)), [], auto);
        expect(live).toEqual(before);
        expect(restored).toEqual(next);
        live = next.state;
        saved = restored.state;
      }
      expect(live.result).toBeDefined();
      expect(resolveRound(live, [], auto).events).toEqual([]);
    },
  );
});
