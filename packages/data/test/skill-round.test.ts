import { describe, expect, it } from 'vitest';
import { createBattle, createRng, resolveRound } from '@wanlinglu/battle-core';
import type { BattleState, Command } from '@wanlinglu/battle-core';
import { createStageSetup, loadTables } from '../src/index.ts';

const tables = loadTables();
function scene(species = 'hero_wayfarer', stage = '1-2', seed = 42, config = tables) {
  const setup = createStageSetup(config, stage);
  return createBattle(
    {
      ...setup,
      player: [
        { species, slot: 0, level: 1 },
        { species: 'jiuweihu', slot: 1, level: 1 },
      ],
    },
    seed,
  );
}
function cast(state: BattleState, skillId: string, targetId?: string, actorId = 'player_0') {
  const orders: Command[] = state.units
    .filter((unit) => unit.alive)
    .map((unit) =>
      unit.id === actorId
        ? { type: 'skill', actorId, skillId, ...(targetId ? { targetId } : {}) }
        : { type: 'defend', actorId: unit.id },
    );
  return resolveRound(state, orders);
}

describe('battle-spec §8 技能与冷却', () => {
  it('§12 用例 9：甘露术第 1 回合可用，第 2 回合降级，第 3 回合恢复', () => {
    const start = scene();
    start.units[1].hp = 10;
    const before = structuredClone(start);
    const first = cast(start, 'dew_spell');
    expect(first.events).toContainEqual({
      t: 'MpChange',
      unitId: 'player_0',
      delta: -8,
      mpAfter: 32,
    });
    expect(first.events).toContainEqual({
      t: 'Heal',
      sourceId: 'player_0',
      targetId: 'player_1',
      amount: 6,
      hpAfter: 16,
    });
    expect(first.state.units[0]).toMatchObject({ mp: 34, cooldowns: { dew_spell: 1 } });
    const second = cast(first.state, 'dew_spell', 'player_1');
    expect(second.events).toContainEqual({ t: 'CommandFallback', actorId: 'player_0' });
    expect(second.events).toContainEqual({
      t: 'ActionStart',
      actorId: 'player_0',
      cmd: { type: 'attack', actorId: 'player_0', targetId: 'enemy_0' },
    });
    expect(second.state.units[0]).toMatchObject({ mp: 36, cooldowns: { dew_spell: 0 } });
    const third = cast(second.state, 'dew_spell');
    expect(third.events).toContainEqual({
      t: 'Heal',
      sourceId: 'player_0',
      targetId: 'player_1',
      amount: 6,
      hpAfter: 22,
    });
    expect(third.state.units[0]).toMatchObject({ mp: 30, cooldowns: { dew_spell: 1 } });
    expect(start).toEqual(before);
    expect(cast(JSON.parse(JSON.stringify(second.state)), 'dew_spell')).toEqual(third);
  });

  it('灵力刚好够时从合法后排目标扣血，差一点则改打前排，不扣费不进冷却', () => {
    const state = scene('xuangui');
    state.units[0].mp = 5;
    const ok = cast(state, 'water_bullet', 'enemy_3');
    expect(ok.events).toContainEqual({ t: 'MpChange', unitId: 'player_0', delta: -5, mpAfter: 0 });
    expect(ok.events.filter((e) => e.t === 'Damage').map((e) => e.targetId)).toEqual(['enemy_3']);
    state.units[0].mp = 4;
    const fallback = cast(state, 'water_bullet', 'enemy_3');
    expect(fallback.events).toContainEqual({ t: 'CommandFallback', actorId: 'player_0' });
    expect(fallback.events.filter((e) => e.t === 'Damage').map((e) => e.targetId)).toEqual([
      'enemy_0',
    ]);
    expect(fallback.state.units[0]).toMatchObject({ mp: 5, cooldowns: { water_bullet: 0 } });
    expect(
      cast(state, 'water_bullet', 'enemy_1')
        .events.filter((e) => e.t === 'Damage')
        .map((e) => e.targetId),
    ).toEqual(['enemy_1']);
  });
  it.each(['unknown_spell', 'bifang_flame'])('未知或未习得的技能 %s 降级为一次普攻', (id) => {
    const result = cast(scene(), id, 'enemy_1');
    expect(result.events.filter((e) => e.t === 'CommandFallback')).toEqual([
      { t: 'CommandFallback', actorId: 'player_0' },
    ]);
    expect(result.events.filter((e) => e.t === 'Damage').map((e) => e.targetId)).toEqual([
      'enemy_1',
    ]);
    expect(result.state.units[0].mp).toBe(40);
  });
  it('提交时锁定受保护后排的近战技能作废，费用与冷却不变', () => {
    const state = scene('zheng');
    const result = cast(state, 'zheng_knock', 'enemy_3');
    expect(result.events).toContainEqual({ t: 'ActionFizzled', actorId: 'player_0' });
    expect(result.events.some((e) => e.t === 'Damage' || e.t === 'CommandFallback')).toBe(false);
    expect(result.state.units[0]).toMatchObject({ mp: 35, cooldowns: { zheng_knock: 0 } });
  });
  it('眩晕跳过施法不扣费、不进冷却、也不抽附加效果', () => {
    const state = scene('bifang');
    state.units[0].statuses = [
      { id: 'stun', value: 0, remaining: 1, stacks: 1, sourceId: 'enemy_0' },
    ];
    const result = cast(state, 'bifang_flame');
    expect(result.events).toContainEqual({
      t: 'ActionSkipped',
      actorId: 'player_0',
      reason: 'stun',
    });
    expect(result.state.units[0]).toMatchObject({ mp: 55, cooldowns: { bifang_flame: 0 } });
    const rng = createRng(state.rngState);
    state.units.forEach(() => rng.next());
    expect(result.state.rngState).toBe(rng.state);
  });
  it('致命技能结束战斗时，已付灵力且保留完整冷却', () => {
    const state = scene('zheng', '1-1');
    state.units[0].stats.spd = 250;
    state.units[2].hp = 1;
    state.units[3].alive = false;
    state.units[3].hp = 0;
    const result = cast(state, 'zheng_knock', 'enemy_0');
    expect(result.state.result).toBe('player');
    expect(result.state.units[0]).toMatchObject({ mp: 29, cooldowns: { zheng_knock: 3 } });
    expect(result.events.filter((e) => e.t === 'StatusApplied')).toHaveLength(0);
  });
  it('群攻每次施法只扣一次费，逐目标在伤害后按效果顺序抽取，死亡目标也消耗固定抽数', () => {
    const config = loadTables();
    const flame = config.skills.find((s) => s.id === 'bifang_flame')!;
    flame.effects.push({ type: 'status', status: 'stun', duration: 1, chancePermille: 500 });
    const state = scene('bifang', '1-2', 13, config);
    state.units[0].stats.spd = 250;
    state.units[2].hp = 1;
    // 修改原表，建战快照仍应使用原有消耗与两项效果。
    flame.mpCost = 0;
    flame.effects[0].duration = 99;
    flame.effects.splice(1);
    const before = structuredClone(state);
    const result = cast(state, 'bifang_flame');
    const rng = createRng(state.rngState);
    state.units.forEach(() => rng.next());
    const victims = ['enemy_0', 'enemy_1', 'enemy_3'];
    const expectedStuns: string[] = [];
    for (const id of victims) {
      rng.next();
      rng.next();
      rng.next(); // 暴击、浮动、必定命中的灼烧
      if (rng.next() < 0.5 && id !== 'enemy_0') expectedStuns.push(id);
    }
    expect(expectedStuns).toEqual(['enemy_1']);
    const expectedOrder = victims.flatMap((id) =>
      id === 'enemy_0'
        ? ['Damage:' + id, 'Death:' + id]
        : ['Damage:' + id, 'burn:' + id, ...(expectedStuns.includes(id) ? ['stun:' + id] : [])],
    );
    const nextActor = result.events.findIndex(
      (e) => e.t === 'ActionStart' && e.actorId !== 'player_0',
    );
    const action = result.events.slice(0, nextActor);
    expect(
      action.flatMap((e) => {
        if (e.t === 'Damage') return ['Damage:' + e.targetId];
        if (e.t === 'Death') return ['Death:' + e.unitId];
        if (e.t === 'StatusApplied' && e.status !== 'tenacity')
          return [e.status + ':' + e.targetId];
        return [];
      }),
    ).toEqual(expectedOrder);
    expect(result.events.filter((e) => e.t === 'MpChange' && e.delta < 0)).toEqual([
      { t: 'MpChange', unitId: 'player_0', delta: -9, mpAfter: 46 },
    ]);
    expect(result.state.units[3].statuses.find((s) => s.id === 'burn')).toMatchObject({
      remaining: 2,
      stacks: 1,
      snapshotAtk: 20,
    });
    expect(result.state.rngState).toBe(rng.state);
    expect(state).toEqual(before);
  });
  it('玄壳自身施放保留扣费与冷却，鹿蜀谣逐个治疗并施加速度修正，无概率抽取', () => {
    const turtle = scene('xuangui');
    const guard = cast(turtle, 'shell_guard');
    expect(guard.state.units[0]).toMatchObject({
      mp: 25,
      cooldowns: { shell_guard: 2 },
      statuses: [{ id: 'shield', value: 26, remaining: 2 }],
    });
    const deer = scene('lushu');
    deer.units[0].hp = 10;
    deer.units[1].hp = 20;
    const song = cast(deer, 'lu_song');
    expect(song.events.filter((e) => e.t === 'Heal').map((e) => [e.targetId, e.hpAfter])).toEqual([
      ['player_0', 19],
      ['player_1', 29],
    ]);
    expect(
      song.events.filter((e) => e.t === 'StatusApplied').map((e) => [e.targetId, e.status]),
    ).toEqual([
      ['player_0', 'spd_up'],
      ['player_1', 'spd_up'],
    ]);
    expect(song.state.units[0]).toMatchObject({
      mp: 44,
      cooldowns: { lu_song: 1 },
      statuses: [{ id: 'spd_up', value: 100, remaining: 1 }],
    });
    const rng = createRng(42);
    deer.units.forEach(() => rng.next());
    expect(song.state.rngState).toBe(rng.state);
    expect(guard.state.rngState).toBe(rng.state);
  });
  it('同一技能未命中、被韧性抵抗和成功命中都消耗相同的随机数', () => {
    function run(chancePermille: number, protectedTarget: boolean) {
      const config = loadTables();
      const knock = config.skills.find((s) => s.id === 'zheng_knock')!;
      knock.effects = [{ type: 'status', status: 'stun', duration: 1, chancePermille }];
      const state = scene('zheng', '1-1', 42, config);
      state.units[0].stats.spd = 250;
      if (protectedTarget)
        state.units[2].statuses = [
          { id: 'tenacity', sourceId: 'enemy_0', stacks: 1, value: 0, remaining: 1 },
        ];
      return cast(state, 'zheng_knock', 'enemy_0');
    }
    const missed = run(0, false);
    const resisted = run(1000, true);
    const applied = run(1000, false);
    expect(missed.events.some((e) => e.t === 'StatusApplied')).toBe(false);
    expect(resisted.events).toContainEqual({
      t: 'StatusResisted',
      targetId: 'enemy_0',
      status: 'stun',
    });
    expect(applied.events).toContainEqual({
      t: 'ActionSkipped',
      actorId: 'enemy_0',
      reason: 'stun',
    });
    expect(missed.state.rngState).toBe(applied.state.rngState);
    expect(resisted.state.rngState).toBe(applied.state.rngState);
  });
  it('T4 快照仍可结算普攻和防御，缺失技能表时使用降级规则', () => {
    const old = scene();
    delete old.rules!.skills;
    const result = cast(old, 'dew_spell');
    expect(result.events).toContainEqual({ t: 'CommandFallback', actorId: 'player_0' });
    expect(result.events.filter((e) => e.t === 'Damage')).toHaveLength(1);
  });
  it('技能选中的目标先被击倒时只改选一次，正常扣费并对新目标结算', () => {
    const state = scene();
    state.units[0].stats.spd = 250;
    state.units[2].hp = 1;
    const orders: Command[] = state.units.map(({ id }) => {
      if (id === 'player_0') return { type: 'attack', actorId: id, targetId: 'enemy_0' };
      if (id === 'player_1')
        return { type: 'skill', actorId: id, skillId: 'flame_claw', targetId: 'enemy_0' };
      return { type: 'defend', actorId: id };
    });
    const result = resolveRound(state, orders);
    expect(result.events.filter((e) => e.t === 'CommandFallback')).toEqual([]);
    expect(result.events).toContainEqual({
      t: 'ActionStart',
      actorId: 'player_1',
      cmd: { type: 'skill', skillId: 'flame_claw', actorId: 'player_1', targetId: 'enemy_1' },
    });
    expect(result.events.filter((e) => e.t === 'Damage').map((e) => e.targetId)).toEqual([
      'enemy_0',
      'enemy_1',
    ]);
    expect(result.state.units[1].mp).toBe(27);
  });
  it('普攻模板的概率效果也按表结算，attack 与 basic_attack 两种指令等价', () => {
    const config = loadTables();
    config.skills
      .find((s) => s.id === 'basic_attack')!
      .effects.push({ type: 'status', status: 'burn', chancePermille: 1000, duration: 3 });
    const state = scene('jiuweihu', '1-1', 42, config);
    const selected = cast(state, 'basic_attack', 'enemy_0');
    const orders: Command[] = state.units.map(({ id }) =>
      id === 'player_0'
        ? { type: 'attack', actorId: id, targetId: 'enemy_0' }
        : { type: 'defend', actorId: id },
    );
    expect(resolveRound(state, orders)).toEqual(selected);
    expect(selected.events).toContainEqual({
      t: 'StatusApplied',
      targetId: 'enemy_0',
      status: 'burn',
      sourceId: 'player_0',
      value: 0,
      snapshotAtk: 18,
      stacks: 1,
      remaining: 3,
    });
    expect(selected.state.units[2].statuses[0]).toMatchObject({ id: 'burn', snapshotAtk: 18 });
  });
});
