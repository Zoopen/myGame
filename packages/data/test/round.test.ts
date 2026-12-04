import { describe, expect, it, vi } from 'vitest';
import {
  createBattle,
  createRng,
  getActionOrder,
  getLegalTargets,
  resolveRound,
  selectTargets,
} from '@wanlinglu/battle-core';
import type { BattleState, RoundCommand, Unit } from '@wanlinglu/battle-core';
import { createStageSetup, loadTables } from '../src/index.ts';

const tables = loadTables();
const scene = (stage = '1-1') => createBattle(createStageSetup(tables, stage), 42);
const defend = (actor: Unit): RoundCommand => ({ type: 'defend', actorId: actor.id });
const attack = (actor: Unit, target: Unit): RoundCommand => ({
  type: 'attack',
  actorId: actor.id,
  targetId: target.id,
});
function commands(state: BattleState, ...orders: RoundCommand[]) {
  return state.units
    .filter((u) => u.alive)
    .map((u) => orders.find((c) => c.actorId === u.id) ?? defend(u));
}
function skill(id: string) {
  return tables.skills.find((s) => s.id === id)!;
}

describe('battle-spec §4 行动顺序', () => {
  it('§12 用例 10：同速抽到 0.9 的敌人先行动，按阵营和槽位抽取', () => {
    const state = scene();
    const [hero, , , enemy] = state.units;
    enemy.stats.spd = hero.stats.spd;
    const next = vi.fn().mockReturnValueOnce(0.2).mockReturnValueOnce(0.9);
    expect(
      getActionOrder([enemy, { ...state.units[1], alive: false }, hero], state.rules!.formations, {
        next,
      }),
    ).toEqual([enemy.id, hero.id]);
    expect(next).toHaveBeenCalledTimes(2);
    expect(getActionOrder([enemy, hero], state.rules!.formations, { next: () => 0.5 })).toEqual([
      hero.id,
      enemy.id,
    ]);
  });
  it('阵型和状态修正先相加、向下取整，速度上限 250', () => {
    const state = createBattle(
      createStageSetup(tables, '1-1', { player: 'crane', enemy: 'balance' }),
      7,
    );
    const [hero, , enemy] = state.units;
    hero.statuses = [{ id: 'spd_up', value: 100, stacks: 1, remaining: 1, sourceId: hero.id }];
    hero.stats.spd = 77;
    enemy.stats.spd = 88;
    const lowerTie = vi.fn().mockReturnValueOnce(0.2).mockReturnValueOnce(0.9);
    expect(getActionOrder([hero, enemy], state.rules!.formations, { next: lowerTie })).toEqual([
      enemy.id,
      hero.id,
    ]);
    const order = () => getActionOrder([enemy, hero], state.rules!.formations, { next: () => 0.5 });
    expect(order()).toEqual([hero.id, enemy.id]); // floor(77 × 1.15) = 88，同值按抽取位置
    enemy.stats.spd = 89;
    expect(order()).toEqual([enemy.id, hero.id]);
    enemy.stats.spd = 999;
    hero.stats.spd = 250;
    expect(order()).toEqual([hero.id, enemy.id]);
  });
});

describe('battle-spec §5 目标', () => {
  it('近战受前排保护，远程和全体可选后排，全体按槽位升序', () => {
    const state = scene('1-2');
    const [hero, , front, other, back] = state.units;
    const board = [back, other, hero, front];
    const ids = (s: string) => getLegalTargets(board, hero, skill(s)).map((u) => u.id);
    expect(ids('basic_attack')).toEqual([front.id, other.id]);
    expect(ids('water_bullet')).toEqual([front.id, other.id, back.id]);
    expect(selectTargets(board, hero, skill('bifang_flame'), back.id).map((u) => u.id)).toEqual([
      front.id,
      other.id,
      back.id,
    ]);
    expect(selectTargets(board, hero, skill('basic_attack'), back.id)).toEqual([]);
    front.alive = other.alive = false;
    expect(ids('basic_attack')).toEqual([back.id]);
    expect(selectTargets(board, hero, skill('water_bullet'), front.id)).toEqual([back]);
    back.alive = false;
    expect(selectTargets(board, hero, skill('basic_attack'), front.id)).toEqual([]);
  });
  it('友方单体、全体、自身和最低生命按技能目标区分，死亡单位不能被选中', () => {
    const state = scene();
    const [hero, fox, enemy] = state.units;
    const board = [fox, enemy, hero];
    expect(selectTargets(board, hero, skill('shell_guard'), enemy.id)).toEqual([hero]);
    expect(selectTargets(board, hero, skill('lu_song'))).toEqual([hero, fox]);
    const single = { target: 'allySingle' as const };
    expect(selectTargets(board, hero, single, fox.id)).toEqual([fox]);
    expect(selectTargets(board, hero, single, enemy.id)).toEqual([]);
    hero.hp = fox.hp = 60;
    expect(selectTargets(board, fox, skill('dew_spell'))).toEqual([hero]);
    fox.hp = 59;
    expect(selectTargets(board, hero, skill('dew_spell'))).toEqual([fox]);
    fox.alive = false;
    expect(selectTargets(board, hero, single, fox.id)).toEqual([hero]);
    expect(selectTargets(board, hero, single)).toEqual([hero]);
  });
});

describe('battle-spec §2–5 整回合', () => {
  it('两次相同输入及 JSON 恢复得到相同结果，指令数组顺序不影响结算，原状态不变', () => {
    const state = scene();
    const [hero, fox, a, b] = state.units;
    const orders = [attack(hero, a), attack(fox, b), attack(a, fox), attack(b, hero)];
    const before = structuredClone(state);
    const result = resolveRound(state, orders);
    expect(result).toEqual(resolveRound(JSON.parse(JSON.stringify(state)), orders.toReversed()));
    expect(state).toEqual(before);
    expect(result.state.round).toBe(1);
    const rng = createRng(state.rngState);
    for (let i = 0; i < 12; i++) rng.next(); // 4 个决胜值，4 次攻击各 2 个随机数
    expect(result.state.rngState).toBe(rng.state);
    expect(result.events[0]).toMatchObject({ t: 'RoundStart', round: 1 });
    expect(result.events.filter((e) => e.t === 'Damage')).toHaveLength(4);
  });
  it('抢先击杀后，下一位改打最小合法槽位，轮到死者只发跳过事件', () => {
    const state = scene('1-2');
    const [hero, fox, a, b, back] = state.units;
    hero.stats.spd = 150;
    fox.stats.spd = 140;
    a.hp = 1;
    const result = resolveRound(
      state,
      commands(state, attack(hero, a), attack(fox, a), attack(back, hero)),
    );
    expect(result.events.filter((e) => e.t === 'Damage').map((e) => e.targetId)).toEqual([
      a.id,
      b.id,
      hero.id,
    ]);
    expect(result.events).toContainEqual({ t: 'ActionSkipped', actorId: a.id, reason: 'dead' });
    expect(result.events).not.toContainEqual(
      expect.objectContaining({ t: 'ActionStart', actorId: a.id }),
    );
  });
  it('受保护的后排不能被提前锁定，也不能攻击友方，作废不消耗伤害随机数', () => {
    const state = scene('1-3');
    const [hero, fox, boss, back] = state.units;
    hero.stats.spd = 150;
    fox.stats.spd = 140;
    boss.hp = 1;
    const result = resolveRound(
      state,
      commands(state, attack(hero, boss), attack(fox, back), attack(back, back)),
    );
    expect(result.events.filter((e) => e.t === 'ActionFizzled').map((e) => e.actorId)).toEqual([
      fox.id,
      back.id,
    ]);
    expect(result.events.filter((e) => e.t === 'Damage')).toHaveLength(1);
  });
  it('防御立即回灵，跨回合保持至自己的下一次行动，随后承受完整伤害', () => {
    const state = scene();
    const [hero, fox, a, b] = state.units;
    a.stats.spd = 200;
    hero.stats.spd = 100;
    b.stats.spd = 10;
    a.stats.atk = b.stats.atk = 40;
    a.stats.crit = b.stats.crit = 0;
    hero.mp = 1;
    hero.stats.maxMp = 39;
    hero.stats.maxHp = hero.hp = 1000;
    const first = resolveRound(state, commands(state, attack(a, hero), attack(b, hero)));
    expect(first.state.units[0].defending).toBe(true);
    expect(
      first.events.flatMap((e) => (e.t === 'MpChange' && e.unitId === hero.id ? [e.delta] : [])),
    ).toEqual([3, 1]);
    const second = resolveRound(
      first.state,
      commands(first.state, attack(a, hero), attack(hero, a), attack(b, hero), defend(fox)),
    );
    const hits = second.events
      .filter((e) => e.t === 'Damage')
      .filter((e) => e.targetId === hero.id);
    expect(hits.map((e) => e.sourceId)).toEqual([a.id, b.id]);
    expect(hits[0].amount).toBeLessThan(hits[1].amount * 0.6);
    expect(second.state.units[0].defending).toBe(false);
    expect(second.state.units[0].mp).toBe(6);
  });
  it('回合末按灼烧、状态、冷却、回灵顺序处理，速度变化下一回合生效', () => {
    const state = scene();
    const [hero, fox] = state.units;
    fox.stats.spd = 100;
    hero.stats.spd = 90;
    hero.mp = 0;
    hero.statuses = [
      { id: 'spd_up', value: 200, remaining: 1, stacks: 1, sourceId: hero.id },
      { id: 'burn', value: 0, remaining: 1, stacks: 1, snapshotAtk: 40, sourceId: 'enemy_0' },
    ];
    hero.cooldowns.dew_spell = 2;
    const first = resolveRound(state, commands(state));
    expect(first.events[0]).toMatchObject({
      t: 'RoundStart',
      order: [hero.id, fox.id, 'enemy_0', 'enemy_1'],
    });
    const burn = first.events.findIndex((e) => e.t === 'Damage');
    const expiry = first.events.findIndex((e) => e.t === 'StatusExpired');
    const regen = first.events.findLastIndex((e) => e.t === 'MpChange');
    expect(burn).toBeGreaterThan(0);
    expect(expiry).toBeGreaterThan(burn);
    expect(regen).toBeGreaterThan(expiry);
    expect(first.state.units[0].cooldowns.dew_spell).toBe(1);
    const next = resolveRound(first.state, commands(first.state));
    expect(next.events[0]).toMatchObject({
      t: 'RoundStart',
      order: expect.arrayContaining([fox.id]),
    });
    if (next.events[0].t === 'RoundStart')
      expect(next.events[0].order.slice(0, 2)).toEqual([fox.id, hero.id]);
  });
  it('全灭立即中止，不结算剩余动作或回合末回灵，重试不会二次结算', () => {
    const state = scene();
    const [hero, , a, b] = state.units;
    a.hp = 1;
    b.alive = false;
    b.hp = 0;
    hero.mp = 1;
    hero.stats.spd = 200;
    const result = resolveRound(state, commands(state, attack(hero, a)));
    expect(result.events.at(-1)).toEqual({ t: 'BattleEnd', result: 'player', round: 1 });
    expect(result.events.filter((e) => e.t === 'ActionStart')).toHaveLength(1);
    expect(result.state.units[0].mp).toBe(1);
    expect(resolveRound(result.state, [])).toEqual({ state: result.state, events: [] });
  });
  it('缺失、重复和不存在的行动者均报告错误，不占用该回合', () => {
    const state = scene();
    expect(() => resolveRound(state, [])).toThrow(/指令/);
    const orders = commands(state);
    expect(() => resolveRound(state, [...orders, orders[0]])).toThrow(/指令/);
    expect(() => resolveRound(state, [...orders, { type: 'defend', actorId: 'unknown' }])).toThrow(
      /指令/,
    );
    expect(state.round).toBe(0);
  });
});

describe('battle-spec §3–5、§10 回合边界', () => {
  it('群体攻击模板按槽位逐个结算伤害，忽略传入目标和阵容数组顺序', () => {
    const state = scene('1-2');
    const [hero, , a, b, c] = state.units;
    // 此处只验证目标与伤害顺序，使用毕方火的群体目标模板。
    state.rules!.basicAttack = {
      ...state.rules!.basicAttack,
      target: skill('bifang_flame').target,
    };
    state.units.reverse();
    const next = resolveRound(state, commands(state, attack(hero, c)));
    expect(next.events.filter((e) => e.t === 'Damage').map((e) => e.targetId)).toEqual([
      a.id,
      b.id,
      c.id,
    ]);
  });
  it('最小建战配置仍可构建单位，完整回合从技能、阵型与状态表取数', () => {
    const { player, enemy } = createStageSetup(tables, '1-1');
    const { species, quality, levels } = tables;
    const state = createBattle({ player, enemy, tables: { species, quality, levels } }, 42);
    expect(state.units).toHaveLength(4);
    expect(() => resolveRound(state, commands(state))).toThrow(/回合配置/);
    expect(() =>
      createBattle(createStageSetup(tables, '1-1', { enemy: 'unknown_formation' }), 42),
    ).toThrow(/unknown_formation/);
  });
  it('直接传入正式数据表也能建战，建战后改表不会影响回合数值', () => {
    const config = loadTables();
    const { player, enemy } = createStageSetup(config, '1-1');
    const state = createBattle({ tables: config, player, enemy }, 12);
    expect(state.rules?.basicAttack.powerPermille).toBe(1000);
    config.skills.find((s) => s.id === 'basic_attack')!.powerPermille = 0;
    config.formations.find((f) => f.id === 'balance')!.dealtPermille.front = 0;
    expect(state.rules?.basicAttack.powerPermille).toBe(1000);
    expect(state.rules?.formations.player.dealtPermille.front).toBe(1000);
    expect(resolveRound(state, commands(state)).state.round).toBe(1);
  });
  it('眩晕跳过行动并按次消耗，韧性依照当回合计数，跳过期间保留原防御', () => {
    const state = scene();
    const hero = state.units[0];
    hero.defending = true;
    hero.statuses = [{ id: 'stun', sourceId: 'enemy_0', stacks: 1, remaining: 1, value: 0 }];
    const first = resolveRound(state, commands(state, attack(hero, state.units[2])));
    expect(first.events).toContainEqual({ t: 'ActionSkipped', actorId: hero.id, reason: 'stun' });
    expect(first.events).toContainEqual({
      t: 'StatusApplied',
      targetId: hero.id,
      status: 'tenacity',
      sourceId: hero.id,
      value: 0,
      stacks: 1,
      remaining: 1,
    });
    expect(first.state.units[0]).toMatchObject({ statuses: [], defending: true });
    expect(first.events.filter((e) => e.t === 'Damage')).toHaveLength(0);
    const next = resolveRound(first.state, commands(first.state, attack(hero, state.units[2])));
    expect(next.state.units[0].defending).toBe(false);
  });
  it('双方同时烧尽时平局，单方行动中全灭时对方获胜', () => {
    const state = scene();
    for (const unit of state.units) {
      unit.hp = 1;
      unit.statuses = [
        { id: 'burn', sourceId: unit.id, stacks: 1, remaining: 2, value: 0, snapshotAtk: 40 },
      ];
    }
    const round = resolveRound(state, commands(state));
    expect(round.events.filter((e) => e.t === 'Death')).toHaveLength(4);
    expect(round.events.at(-1)).toEqual({ t: 'BattleEnd', result: 'draw', round: 1 });
    state.units[1].alive = false;
    state.units[1].hp = 0;
    state.units[2].stats.spd = 250;
    expect(
      resolveRound(state, commands(state, attack(state.units[2], state.units[0]))).state.result,
    ).toBe('enemy');
  });
  it('第 30 回合后平局，已满的灵力不溢出，也不产生虚假的回复事件', () => {
    const state = scene();
    state.round = 28;
    const first = resolveRound(state, commands(state));
    expect(first.state.result).toBeUndefined();
    const next = resolveRound(first.state, commands(first.state));
    expect(next.events.at(-1)).toEqual({ t: 'BattleEnd', result: 'draw', round: 30 });
    expect(next.events.filter((e) => e.t === 'MpChange')).toHaveLength(0);
    expect(first.state.units.map((u) => u.mp)).toEqual(state.units.map((u) => u.stats.maxMp));
  });
});
