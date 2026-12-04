import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createBattle, replayEvents, replayFrames, resolveRound } from '@wanlinglu/battle-core';
import type { BattleState, Command, RoundEvent } from '@wanlinglu/battle-core';
import { createStageSetup, loadTables } from '../src/index.ts';

const setup = createStageSetup(loadTables(), '1-1');
function scene() {
  return createBattle(
    {
      ...setup,
      player: [
        { species: 'xuangui', level: 1, slot: 0 },
        { species: 'bifang', level: 1, slot: 1 },
      ],
    },
    42,
  );
}
function defend(state: BattleState): Command[] {
  return state.units.filter((u) => u.alive).map((u) => ({ type: 'defend', actorId: u.id }));
}

describe('battle-spec §10–12 完整事件回放', () => {
  it('§11 逐事件快照保留当时的血量、状态和冷却，并沿用完整日志校验', () => {
    const initial = scene();
    const round = resolveRound(
      initial,
      [{ type: 'skill', actorId: 'player_0', skillId: 'shell_guard' }],
      { autoBattle: true },
    );
    const frames = replayFrames(initial, round.events);
    expect(frames).toHaveLength(round.events.length);
    expect(frames[0].units).toEqual(initial.units);
    for (const [index, event] of round.events.entries()) {
      const units = frames[index].units;
      if (event.t === 'Damage')
        expect(units.find((u) => u.id === event.targetId)?.hp).toBe(event.hpAfter);
      if (event.t === 'StatusApplied')
        expect(units.find((u) => u.id === event.targetId)?.statuses).toContainEqual(
          expect.objectContaining({
            id: event.status,
            value: event.value,
            remaining: event.remaining,
          }),
        );
      if (event.t === 'CooldownChange')
        expect(units.find((u) => u.id === event.unitId)?.cooldowns[event.skillId]).toBe(
          event.remaining,
        );
    }
    expect(frames.at(-1)).toEqual(round.state);
    expect(replayFrames(initial, [])).toEqual([]);
    expect(() => replayFrames(initial, round.events.slice(0, -1))).toThrow('缺少 RoundEnd');
  });

  it('记录施法快照、冷却、持续时间及 RNG 游标，仅凭初始单位与日志便可恢复下一回合', () => {
    const start = scene();
    const first = resolveRound(
      start,
      [{ type: 'skill', actorId: 'player_0', skillId: 'shell_guard' }],
      { autoBattle: true },
    );
    expect(first.events).toContainEqual({
      t: 'StatusApplied',
      targetId: 'enemy_0',
      status: 'burn',
      sourceId: 'player_1',
      value: 0,
      snapshotAtk: 20,
      stacks: 1,
      remaining: 3,
    });
    expect(first.events).toContainEqual({
      t: 'StatusApplied',
      targetId: 'player_0',
      status: 'shield',
      sourceId: 'player_0',
      value: 26,
      stacks: 1,
      remaining: 3,
    });
    expect(first.events.filter((e) => e.t === 'CooldownChange' && e.unitId === 'player_0')).toEqual(
      [
        { t: 'CooldownChange', unitId: 'player_0', skillId: 'shell_guard', remaining: 3 },
        { t: 'CooldownChange', unitId: 'player_0', skillId: 'shell_guard', remaining: 2 },
      ],
    );
    expect(first.events).toContainEqual({
      t: 'StatusDurationChanged',
      targetId: 'enemy_0',
      status: 'burn',
      remaining: 2,
    });
    expect(first.events.at(-1)).toEqual({
      t: 'RoundEnd',
      round: 1,
      rngState: first.state.rngState,
    });
    const second = resolveRound(first.state, [], { autoBattle: true });
    const log = JSON.parse(JSON.stringify([...first.events, ...second.events]));
    const base = { ...start };
    delete base.rules;
    base.units = base.units.toReversed();
    const before = structuredClone(base);
    const restored = replayEvents(base, log);
    expect(restored.units[0].statuses).toContainEqual(
      expect.objectContaining({ id: 'shield', value: 10 }),
    );
    const expected = { ...second.state };
    delete expected.rules;
    expect(restored).toStrictEqual(expected);
    expect(base).toStrictEqual(before);
    expect(
      resolveRound({ ...restored, rules: start.rules }, [], { autoBattle: true }),
    ).toStrictEqual(resolveRound(second.state, [], { autoBattle: true }));
  });

  it('跳过眩晕保留防御，作废的技能解除原防御且不新设冷却', () => {
    const start = scene();
    const [turtle, bird] = start.units;
    turtle.defending = bird.defending = true;
    turtle.statuses = [{ id: 'stun', sourceId: 'enemy_0', value: 0, stacks: 1, remaining: 1 }];
    bird.skills.push('water_bullet');
    const cmd = defend(start).filter((c) => c.actorId !== bird.id);
    cmd.push({ type: 'skill', actorId: bird.id, skillId: 'water_bullet', targetId: turtle.id });
    const first = resolveRound(start, cmd);
    expect(first.events).toContainEqual({ t: 'ActionFizzled', actorId: bird.id });
    expect(first.events).toContainEqual({ t: 'ActionSkipped', actorId: turtle.id, reason: 'stun' });
    expect(first.state.units.map((u) => u.defending)).toEqual([true, false, true, true]);
    expect(first.state.units[1].cooldowns).not.toHaveProperty('water_bullet');
    expect(replayEvents(start, first.events)).toStrictEqual(first.state);
  });

  it('第 30 回合的行动击杀优先判胜，立即结束并保留本次施法的完整冷却', () => {
    const start = scene();
    start.round = 29;
    const [, bird, a, b] = start.units;
    a.hp = b.hp = 1;
    const result = resolveRound(start, [], { autoBattle: true });
    expect(result.state.units[1].cooldowns.bifang_flame).toBe(2);
    expect(result.events.filter((e) => e.t === 'ActionStart').map((e) => e.actorId)).toEqual([
      bird.id,
    ]);
    expect(result.events.slice(-2)).toEqual([
      { t: 'RoundEnd', round: 30, rngState: result.state.rngState },
      { t: 'BattleEnd', round: 30, result: 'player' },
    ]);
    expect(replayEvents(start, result.events)).toStrictEqual(result.state);
    expect(resolveRound(result.state, [{ type: 'defend', actorId: 'missing' }])).toEqual({
      state: result.state,
      events: [],
    });
  });

  it.each(['player', 'enemy', 'draw'] as const)('第 30 回合末统一结算灼烧后判定 %s', (winner) => {
    const start = scene();
    start.round = 29;
    for (const unit of start.units) {
      if (unit.side === winner) continue;
      unit.hp = 1;
      unit.statuses = [
        { id: 'burn', sourceId: unit.id, stacks: 1, remaining: 1, value: 0, snapshotAtk: 40 },
      ];
    }
    const result = resolveRound(start, defend(start));
    expect(result.events.at(-1)).toEqual({ t: 'BattleEnd', round: 30, result: winner });
    expect(result.events.filter((e) => e.t === 'Death')).toHaveLength(winner === 'draw' ? 4 : 2);
    expect(replayEvents(start, result.events)).toStrictEqual(result.state);
  });

  it('已到上限的旧状态直接记录结局，不开始第 31 回合或消耗随机数', () => {
    const start = scene();
    start.round = 30;
    const result = resolveRound(start, []);
    expect(result.events).toEqual([{ t: 'BattleEnd', result: 'draw', round: 30 }]);
    expect(replayEvents(start, result.events)).toStrictEqual(result.state);
    expect(replayEvents(result.state, [])).toBe(result.state);
  });

  it('双方持续防御 30 回合仍存活，日志只给出一个平局，重放后的战斗也已结束', () => {
    const start = scene();
    let state = start;
    const log: RoundEvent[] = [];
    for (let round = 1; round <= 30; round++) {
      const next = resolveRound(state, defend(state));
      expect(next.state.result).toBe(round === 30 ? 'draw' : undefined);
      log.push(...next.events);
      state = next.state;
    }
    expect(log.filter((e) => e.t === 'BattleEnd')).toEqual([
      { t: 'BattleEnd', round: 30, result: 'draw' },
    ]);
    expect(state.units.every((u) => u.alive && u.hp === u.stats.maxHp)).toBe(true);
    const restored = replayEvents(start, log);
    expect(restored).toStrictEqual(state);
    expect(resolveRound(restored, []).events).toEqual([]);
  });

  it('恢复已有眩晕和韧性的单位，替换韧性后保留实际状态顺序', () => {
    const start = scene();
    const target = start.units[1];
    target.stats.spd = 250;
    target.statuses = [
      { id: 'tenacity', stacks: 1, remaining: 2, value: 0, sourceId: target.id },
      { id: 'shield', stacks: 1, remaining: 2, value: 5, sourceId: target.id },
      { id: 'stun', stacks: 1, remaining: 1, value: 0, sourceId: 'enemy_0' },
    ];
    // 在其他单位的行动中结束，保留这次替换后的韧性以核对位置。
    const turtle = start.units[0];
    turtle.stats.spd = 200;
    start.units[2].hp = 1;
    start.units[3].hp = 0;
    start.units[3].alive = false;
    const cmd = defend(start).filter((c) => c.actorId !== turtle.id);
    cmd.push({ type: 'skill', actorId: turtle.id, skillId: 'water_bullet', targetId: 'enemy_0' });
    delete turtle.cooldowns.water_bullet;
    const first = resolveRound(start, cmd);
    expect(first.events).toContainEqual({
      t: 'CooldownChange',
      unitId: turtle.id,
      skillId: 'water_bullet',
      remaining: 0,
    });
    expect(first.state.units[1].statuses.map((s) => s.id)).toEqual(['shield', 'tenacity']);
    expect(replayEvents(start, first.events)).toStrictEqual(first.state);
  });

  it('缺少回合结束记录的旧日志不能冒充可续战的状态', () => {
    const start = scene();
    const first = resolveRound(start, defend(start));
    expect(() =>
      replayEvents(
        start,
        first.events.filter((e) => e.t !== 'RoundEnd'),
      ),
    ).toThrow(/RoundEnd/);
  });

  it('架构 §6 黄金快照：1-1 种子 42，玄龟首回合玄壳，毕方全程自动', () => {
    const start = scene();
    let state = start;
    const log: RoundEvent[] = [];
    while (!state.result && state.round < 30) {
      const commands: Command[] = state.round
        ? []
        : [{ type: 'skill', actorId: 'player_0', skillId: 'shell_guard' }];
      const next = resolveRound(state, commands, { autoBattle: true });
      log.push(...next.events);
      state = next.state;
    }
    expect([state.result, state.round, state.rngState, state.units.map((u) => u.hp)]).toEqual([
      'player',
      3,
      1511859870,
      [113, 80, 0, 0],
    ]);
    const file = new URL('./fixtures/stage-1-1-seed-42.jsonl', import.meta.url);
    const golden = readFileSync(file, 'utf8')
      .trimEnd()
      .split('\n')
      .map((line) => JSON.parse(line));
    expect(log).toStrictEqual(golden);
    expect(replayEvents(start, golden)).toStrictEqual(state);
  });
});
