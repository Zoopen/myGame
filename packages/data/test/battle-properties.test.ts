import assert from 'node:assert/strict';
import fc from 'fast-check';
import { describe, it } from 'vitest';
import { createBattle, createRng, replayEvents, resolveRound } from '@wanlinglu/battle-core';
import type { BattleState, Command, RoundEvent } from '@wanlinglu/battle-core';
import { createStageSetup, loadTables } from '../src/index.ts';

const tables = loadTables();
const seed = fc.integer({ min: 0, max: 0xffffffff });
const team = fc.uniqueArray(
  fc.record({
    species: fc.constantFrom('xuangui', 'bifang', 'lushu', 'zheng', 'jiuweihu', 'hero_wayfarer'),
    level: fc.integer({ min: 1, max: 5 }),
    slot: fc.integer({ min: 0, max: 4 }),
  }),
  { selector: (u) => u.slot, minLength: 1, maxLength: 5 },
);
const order = fc.constantFrom('auto', 'attack', 'defend', 'skill', 'fallback');
const script = fc.array(fc.array(order, { minLength: 5, maxLength: 5 }), {
  minLength: 1,
  maxLength: 5,
});
const options = { numRuns: 128, seed: 20261202 };

function commandsFor(state: BattleState, choices: readonly string[]): Command[] {
  const enemies = state.units
    .filter((u) => u.alive && u.side === 'enemy')
    .sort((a, b) => a.slot - b.slot);
  return state.units
    .filter((u) => u.alive && u.side === 'player')
    .flatMap((u): Command[] => {
      const targetId = enemies[(state.round + u.slot) % enemies.length].id;
      switch (choices[u.slot]) {
        case 'defend':
          return [{ type: 'defend', actorId: u.id }];
        case 'attack':
          return [{ type: 'attack', actorId: u.id, targetId }];
        case 'skill':
          return [{ type: 'skill', actorId: u.id, skillId: u.skills.at(-1)!, targetId }];
        case 'fallback':
          return [{ type: 'skill', actorId: u.id, skillId: 'unknown_skill', targetId }];
        default:
          return [];
      }
    });
}

// 从事件前的生命、灵力出发，逐条检查，能发现同一回合内先越界再恢复的情况。
function checkVitalEvents(start: BattleState, events: readonly RoundEvent[]) {
  const units = new Map(start.units.map((u) => [u.id, { ...u }]));
  for (const e of events) {
    if (e.t === 'Damage' || e.t === 'Heal') {
      const target = units.get(e.targetId)!;
      assert.ok(target.alive && target.hp > 0);
      assert.equal(e.hpAfter, target.hp + (e.t === 'Heal' ? e.amount : -e.amount));
      assert.ok(e.hpAfter >= 0 && e.hpAfter <= target.stats.maxHp);
      target.hp = e.hpAfter;
    } else if (e.t === 'MpChange') {
      const target = units.get(e.unitId)!;
      assert.equal(e.mpAfter, target.mp + e.delta);
      assert.ok(e.mpAfter >= 0 && e.mpAfter <= target.stats.maxMp);
      target.mp = e.mpAfter;
    } else if (e.t === 'Death') {
      const target = units.get(e.unitId)!;
      assert.equal(target.hp, 0);
      assert.ok(target.alive);
      target.alive = false;
    } else if (e.t === 'ActionStart') {
      const actor = units.get(e.actorId)!;
      assert.ok(actor.alive && actor.hp > 0);
    }
  }
}

describe('battle-spec §10–12 性质测试', () => {
  it('同种子与指令产生相同事件，数值和死亡约束逐事件成立，仅用日志还原每个回合及终局', () => {
    fc.assert(
      fc.property(
        seed,
        fc.constantFrom('1-1', '1-2', '1-3'),
        team,
        script,
        (battleSeed, stage, player, plan) => {
          const setup = { ...createStageSetup(tables, stage), player };
          const initial = createBattle(setup, battleSeed);
          let live = initial;
          let repeated = createBattle(setup, battleSeed);
          let restored = initial;
          const log: RoundEvent[] = [];
          while (!live.result && live.round < 30) {
            const orders = commandsFor(live, plan[live.round % plan.length]);
            const next = resolveRound(live, orders, { autoBattle: true });
            const again = resolveRound(repeated, orders.toReversed(), { autoBattle: true });
            assert.deepEqual(again, next);
            checkVitalEvents(live, next.events);
            restored = replayEvents(restored, JSON.parse(JSON.stringify(next.events)));
            assert.deepEqual(restored, next.state);
            for (const u of next.state.units) {
              assert.ok(u.hp >= 0 && u.hp <= u.stats.maxHp && u.mp >= 0);
              assert.equal(u.alive, u.hp > 0);
            }
            log.push(...next.events);
            repeated = again.state;
            live = next.state;
          }
          assert.ok(live.result);
          assert.equal(log.filter((e) => e.t === 'BattleEnd').length, 1);
          assert.equal(log.at(-1)?.t, 'BattleEnd');
          assert.deepEqual(replayEvents(initial, log), live);
        },
      ),
      options,
    );
  });

  it('同一批目标的攻击、治疗、防御和群攻只按行动与目标消耗规定抽数', () => {
    const modes = fc.constantFrom('attack', 'defend', 'dew_spell', 'bifang_flame');
    fc.assert(
      fc.property(
        seed,
        modes,
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1, max: 200 }),
        (battleSeed, mode, count, power) => {
          const start = createBattle(
            {
              tables,
              player: [
                { species: mode === 'dew_spell' ? 'hero_wayfarer' : 'bifang', level: 1, slot: 0 },
              ],
              enemy: Array.from({ length: count }, (_, slot) => ({
                species: 'qingya_ling',
                level: 1,
                slot,
              })),
            },
            battleSeed,
          );
          for (const u of start.units) u.hp = u.stats.maxHp = 10000;
          const orders: Command[] = start.units.map((u) => {
            if (u.side === 'enemy' || mode === 'defend') return { type: 'defend', actorId: u.id };
            if (mode === 'attack') return { type: 'attack', actorId: u.id, targetId: 'enemy_0' };
            return { type: 'skill', skillId: mode, actorId: u.id };
          });
          const changed = structuredClone(start);
          const caster = changed.units[0];
          caster.hp = 1;
          caster.stats.atk = caster.stats.matk = power;
          caster.stats.crit = 75;
          for (const enemy of changed.units.slice(1)) enemy.stats.def = enemy.stats.mdef = power;
          const burn = changed.rules!.skills!.find((s) => s.id === 'bifang_flame')!.effects[0];
          if (burn.type === 'status') burn.chancePermille = 0;
          const expected = createRng(battleSeed);
          const hitDraws = mode === 'bifang_flame' ? 3 * count : mode === 'attack' ? 2 : 0;
          for (let i = 0; i < start.units.length + hitDraws; i++) expected.next();
          for (const state of [start, changed]) {
            const result = resolveRound(state, orders);
            assert.equal(result.state.rngState, expected.state);
          }
        },
      ),
      options,
    );
  });
});
