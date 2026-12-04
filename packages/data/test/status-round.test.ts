import { describe, expect, it } from 'vitest';
import { createBattle, resolveRound } from '@wanlinglu/battle-core';
import type { BattleState, Command, UnitSetup } from '@wanlinglu/battle-core';
import { loadTables } from '../src/index.ts';

const tables = loadTables();

function scene(player: UnitSetup[], enemy = 'cangyan_wolf_king', seed = 42, config = tables) {
  return createBattle(
    { tables: config, player, enemy: [{ species: enemy, slot: 0, level: 1 }] },
    seed,
  );
}

function cast(actorId: string, skillId: string, targetId?: string): Command {
  return { type: 'skill', actorId, skillId, targetId };
}

function play(state: BattleState, ...commands: Command[]) {
  return resolveRound(
    state,
    state.units
      .filter((u) => u.alive)
      .map((u) => commands.find((c) => c.actorId === u.id) ?? { type: 'defend', actorId: u.id }),
  );
}

describe('battle-spec §3、§7 状态跨回合结算', () => {
  it('§12 用例 8：两次击石只挂一次眩晕，跳过时获得韧性，并抵抗到下一回合结束', () => {
    // 种子 73 下，三回合中的四次击石均通过正式表 350‰ 的命中判定。
    const state = scene(
      [4, 3, 2, 1].map((level, slot) => ({ species: 'zheng', level, slot })),
      'manman',
      73,
    );
    const knock = (actor: string) => cast(actor, 'zheng_knock', 'enemy_0');
    const first = play(state, knock('player_0'), knock('player_1'));
    const stunned = { id: 'stun', remaining: 1, stacks: 1, value: 0, sourceId: 'player_0' };
    expect(first.state.units[4].statuses).toEqual([stunned]);
    expect(first.events.filter((e) => e.t === 'StatusApplied')).toHaveLength(1);
    expect(first.events.filter((e) => e.t === 'Damage').map((e) => e.sourceId)).toEqual([
      'player_0',
      'player_1',
    ]);
    expect(first.events.some((e) => e.t === 'ActionSkipped' || e.t === 'StatusResisted')).toBe(
      false,
    );

    const second = play(first.state, knock('player_2'));
    expect(
      second.events.filter((e) => e.t === 'ActionSkipped' || e.t.startsWith('Status')),
    ).toEqual([
      { t: 'ActionSkipped', actorId: 'enemy_0', reason: 'stun' },
      { t: 'StatusExpired', targetId: 'enemy_0', status: 'stun' },
      {
        t: 'StatusApplied',
        targetId: 'enemy_0',
        status: 'tenacity',
        sourceId: 'enemy_0',
        value: 0,
        stacks: 1,
        remaining: 2,
      },
      { t: 'StatusResisted', targetId: 'enemy_0', status: 'stun' },
      { t: 'StatusDurationChanged', targetId: 'enemy_0', status: 'tenacity', remaining: 1 },
    ]);
    const tenacity = { id: 'tenacity', remaining: 1, stacks: 1, value: 0, sourceId: 'enemy_0' };
    expect(second.state.units[4].statuses).toEqual([tenacity]);
    expect(play(JSON.parse(JSON.stringify(first.state)), knock('player_2'))).toEqual(second);
    // spec §7：韧性持续到下一回合结束，被眩晕的单位在该回合必定能行动。
    const third = play(second.state, knock('player_3'));
    expect(third.events.filter((e) => e.t === 'ActionSkipped' || e.t.startsWith('Status'))).toEqual(
      [
        { t: 'StatusResisted', targetId: 'enemy_0', status: 'stun' },
        { t: 'StatusExpired', targetId: 'enemy_0', status: 'tenacity' },
      ],
    );
    expect(third.events).toContainEqual({
      t: 'ActionStart',
      actorId: 'enemy_0',
      cmd: { type: 'defend', actorId: 'enemy_0' },
    });
    expect(third.state.units[4].statuses).toEqual([]);
  });

  it('§12 用例 8：状态定义省略可选 kind 的快照也能识别眩晕控制', () => {
    const state = scene([{ species: 'zheng', slot: 0, level: 1 }]);
    const stun = state.rules.statuses.find((s) => s.id === 'stun')!;
    delete stun.kind;
    state.units[1].statuses = [
      { id: 'tenacity', sourceId: 'enemy_0', remaining: 1, value: 0, stacks: 1 },
    ];
    const result = play(
      JSON.parse(JSON.stringify(state)),
      cast('player_0', 'zheng_knock', 'enemy_0'),
    );
    expect(result.events).toContainEqual({
      t: 'StatusResisted',
      targetId: 'enemy_0',
      status: 'stun',
    });
    expect(result.events.some((e) => e.t === 'ActionSkipped')).toBe(false);
  });

  it.each([
    { value: 7, remaining: 1, total: 33, turns: 3 },
    { value: 120, remaining: 4, total: 130, turns: 4 },
  ])(
    '玄壳叠加到余盾 $value，护盾上限为最大生命，剩余时长取较大者',
    ({ value, remaining, total, turns }) => {
      const state = scene([{ species: 'xuangui', slot: 0, level: 1 }]);
      state.units[0].statuses = [
        { id: 'shield', value, remaining, stacks: 1, sourceId: 'player_0' },
      ];
      const before = structuredClone(state);
      const result = play(state, cast('player_0', 'shell_guard'));
      expect(result.events).toContainEqual({
        t: 'StatusApplied',
        targetId: 'player_0',
        status: 'shield',
        sourceId: 'player_0',
        value: total,
        stacks: 1,
        remaining: turns,
      });
      expect(result.state.units[0].statuses).toEqual([
        { id: 'shield', value: total, remaining: turns - 1, stacks: 1, sourceId: 'player_0' },
      ]);
      expect(state).toEqual(before);
    },
  );

  it('§3、§6：最后一回合的盾先吸收灼烧，状态只过期一次，最后回灵', () => {
    const state = scene([{ species: 'xuangui', slot: 0, level: 1 }]);
    const turtle = state.units[0];
    turtle.hp = 100;
    turtle.mp = 0;
    turtle.cooldowns.shell_guard = 1;
    turtle.statuses = [
      { id: 'shield', value: 5, remaining: 1, stacks: 1, sourceId: turtle.id },
      { id: 'burn', value: 0, remaining: 1, stacks: 2, sourceId: 'enemy_0', snapshotAtk: 27 },
    ];
    const result = play(state);
    expect(result.events.slice(-6)).toEqual([
      {
        t: 'Damage',
        sourceId: 'enemy_0',
        targetId: turtle.id,
        amount: 7,
        absorbed: 5,
        hpAfter: 93,
        crit: false,
        elem: 'even',
      },
      { t: 'StatusExpired', targetId: turtle.id, status: 'shield' },
      { t: 'StatusExpired', targetId: turtle.id, status: 'burn' },
      { t: 'CooldownChange', unitId: turtle.id, skillId: 'shell_guard', remaining: 0 },
      { t: 'MpChange', unitId: turtle.id, delta: 1, mpAfter: 4 },
      { t: 'RoundEnd', round: 1, rngState: result.state.rngState },
    ]);
    expect(result.state.units[0]).toMatchObject({
      hp: 93,
      statuses: [],
      cooldowns: { shell_guard: 0 },
    });
  });

  it('两只毕方轮流施法，每次加一层，满五层后仍刷新持续和施法者快照', () => {
    let state = scene([
      { species: 'bifang', slot: 0, level: 4 },
      { species: 'bifang', slot: 1, level: 1 },
    ]);
    // 让测试目标承受六次施法及后续两回合灼烧。
    state.units[2].stats.maxHp = 300;
    state.units[2].hp = 300;
    // 法攻分别为 27 和 20。第六次由低法攻的毕方刷新，整组五层改按新快照结算。
    const damage = [6, 10, 18, 20, 30, 25];
    for (const [i, amount] of damage.entries()) {
      const actor = state.units[i % 2];
      const result = play(state, cast(actor.id, 'bifang_flame'));
      const stacks = Math.min(i + 1, 5);
      expect(result.events).toContainEqual({
        t: 'StatusApplied',
        targetId: 'enemy_0',
        status: 'burn',
        sourceId: actor.id,
        value: 0,
        snapshotAtk: actor.stats.matk,
        stacks,
        remaining: 3,
      });
      expect(result.state.units[2].statuses).toEqual([
        {
          id: 'burn',
          value: 0,
          sourceId: actor.id,
          stacks,
          remaining: 2,
          snapshotAtk: actor.stats.matk,
        },
      ]);
      expect(result.events.filter((e) => e.t === 'Damage').at(-1)).toMatchObject({
        sourceId: actor.id,
        targetId: 'enemy_0',
        amount,
        crit: false,
      });
      state = result.state;
    }
    const seventh = play(state);
    expect(seventh.state.units[2].statuses[0].remaining).toBe(1);
    const eighth = play(seventh.state);
    for (const result of [seventh, eighth]) {
      expect(result.events.filter((e) => e.t === 'Damage')).toMatchObject([
        { sourceId: 'player_1', amount: 25 },
      ]);
    }
    expect(eighth.events).toContainEqual({
      t: 'StatusExpired',
      status: 'burn',
      targetId: 'enemy_0',
    });
    expect(eighth.state.units[2].statuses).toEqual([]);
    expect(play(eighth.state).events.some((e) => e.t === 'Damage')).toBe(false);
  });

  it('§7 已保存的技能即使携带多层参数，每次命中的灼烧也只增加一层', () => {
    const state = scene([{ species: 'bifang', slot: 0, level: 1 }]);
    const flame = state.rules.skills.find((s) => s.id === 'bifang_flame')!;
    flame.effects = [
      { type: 'status', status: 'burn', chancePermille: 1000, duration: 3, stacks: 3 },
    ];
    const result = play(JSON.parse(JSON.stringify(state)), cast('player_0', 'bifang_flame'));
    expect(result.state.units[1].statuses).toMatchObject([{ id: 'burn', stacks: 1 }]);
  });

  it.each([
    { buffFirst: true, snapshot: 30, dot: 7 },
    { buffFirst: false, snapshot: 20, dot: 5 },
  ])(
    '§6–8 自身依次获得法攻和灼烧，快照按灼烧施加时的法攻 $snapshot 锁定',
    ({ buffFirst, snapshot, dot }) => {
      const config = loadTables();
      config.statuses.push({ id: 'matk_up', kind: 'buff', durationUnit: 'rounds', maxStacks: 1 });
      const flame = config.skills.find((s) => s.id === 'bifang_flame')!;
      flame.target = 'self';
      const buff = { type: 'statMod', stat: 'matk', modPermille: 500, duration: 1 } as const;
      const [burn] = flame.effects;
      flame.effects = buffFirst ? [buff, burn] : [burn, buff];
      const state = scene(
        [{ species: 'bifang', slot: 0, level: 1 }],
        'cangyan_wolf_king',
        42,
        config,
      );
      const first = play(state, cast('player_0', flame.id));
      expect(first.state.units[0].statuses).toMatchObject([{ id: 'burn', snapshotAtk: snapshot }]);
      expect(first.events.filter((e) => e.t === 'Damage').at(-1)).toMatchObject({ amount: dot });
      expect(play(first.state).events.filter((e) => e.t === 'Damage')).toMatchObject([
        { amount: dot },
      ]);
    },
  );

  it.each([
    { previous: -300, expected: -300 },
    { previous: -50, expected: -100 },
  ])(
    '§7 同名减益刷新时保留效果更强的数值：原有 $previous‰ 再中 -100‰ 得 $expected‰',
    ({ previous, expected }) => {
      const config = loadTables();
      config.statuses.push({
        id: 'spd_down',
        kind: 'debuff',
        durationUnit: 'rounds',
        maxStacks: 1,
      });
      const knock = config.skills.find((s) => s.id === 'zheng_knock')!;
      knock.effects = [{ type: 'statMod', stat: 'spd', modPermille: -100, duration: 2 }];
      const state = scene(
        [{ species: 'zheng', slot: 0, level: 1 }],
        'cangyan_wolf_king',
        42,
        config,
      );
      const enemy = state.units[1];
      enemy.statuses = [
        { id: 'spd_down', value: previous, remaining: 4, stacks: 1, sourceId: 'x' },
      ];
      const next = play(state, cast('player_0', knock.id, enemy.id));
      expect(next.state.units[1].statuses).toMatchObject([
        { id: 'spd_down', value: expected, remaining: 1 },
      ]);
    },
  );

  it('鹿蜀谣刷新同名增益时取较大数值，速度次回合生效，过期后恢复原先手', () => {
    const state = scene(
      [
        { species: 'lushu', slot: 0, level: 1 },
        { species: 'hero_wayfarer', slot: 1, level: 1 },
      ],
      'bifang',
    );
    const [deer, hero, enemy] = state.units;
    for (const [unit, value] of [
      [deer, 250],
      [hero, 40],
    ] as const) {
      unit.statuses = [{ id: 'spd_up', value, remaining: 4, stacks: 1, sourceId: deer.id }];
    }
    const first = play(state, cast(deer.id, 'lu_song'));
    expect(first.events[0]).toMatchObject({ order: [deer.id, enemy.id, hero.id] });
    expect(first.state.units[0].statuses).toMatchObject([
      { id: 'spd_up', remaining: 1, value: 250, stacks: 1 },
    ]);
    expect(first.state.units[1].statuses).toMatchObject([
      { id: 'spd_up', remaining: 1, value: 100, stacks: 1 },
    ]);
    const second = play(first.state);
    expect(second.events[0]).toMatchObject({ order: [deer.id, hero.id, enemy.id] });
    expect(second.events.filter((e) => e.t === 'StatusExpired').map((e) => e.targetId)).toEqual([
      deer.id,
      hero.id,
    ]);
    expect(play(second.state).events[0]).toMatchObject({ order: [deer.id, enemy.id, hero.id] });
    expect(second.state.units[1].stats.spd).toBe(60);
  });
});
