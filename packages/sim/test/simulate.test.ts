import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBattle, resolveRound } from '@wanlinglu/battle-core';
import * as data from '@wanlinglu/data';
import { simulateStage } from '../src/simulate.ts';
import { smartCommands } from '../src/smart.ts';

afterEach(() => vi.restoreAllMocks());

function mirrorMatch(maxHp: number) {
  const tables = data.loadTables();
  const species = tables.species.find((row) => row.id === 'qingya_ling')!;
  species.base.maxHp = maxHp;
  species.skills = ['basic_attack'];
  tables.campaign.initialParty = [{ species: species.id, level: 1 }];
  tables.stages.find((row) => row.id === '1-1')!.enemies = [
    { species: species.id, level: 1, slot: 0 },
  ];
  vi.spyOn(data, 'loadTables').mockReturnValue(tables);
}

describe('T9 / architecture §6 自动对战模拟', () => {
  it.each(['1-1', '1-2', '1-3'])(
    '关卡 %s 从指定种子连续运行，跨 uint32 边界后统计仍与独立对局一致',
    (stageId) => {
      const setup = data.createStageSetup(data.loadTables(), stageId);
      const seeds = [0xfffffffe, 0xffffffff, 0, 1];
      const battles = seeds.map((seed) => {
        let state = createBattle(setup, seed);
        while (!state.result) state = resolveRound(state, [], { autoBattle: true }).state;
        return state;
      });
      const wins = battles.filter((state) => state.result === 'player').length;
      const rounds = battles.map((state) => state.round);
      const playerHp = battles.flatMap((state) =>
        state.units.filter((unit) => unit.side === 'player').map((unit) => unit.hp),
      );
      const winRatios = battles
        .filter((state) => state.result === 'player')
        .map((state) => {
          const party = state.units.filter((unit) => unit.side === 'player');
          const sum = (pick: (u: (typeof party)[number]) => number) =>
            party.reduce((total, unit) => total + pick(unit), 0);
          return sum((u) => u.hp) / sum((u) => u.stats.maxHp);
        });
      const expected = {
        stageId,
        policy: 'auto',
        runs: seeds.length,
        startSeed: seeds[0],
        wins,
        losses: battles.filter((state) => state.result === 'enemy').length,
        draws: battles.filter((state) => state.result === 'draw').length,
        winRate: wins / seeds.length,
        averageRounds: rounds.reduce((a, b) => a + b, 0) / seeds.length,
        averageRemainingHp: playerHp.reduce((a, b) => a + b, 0) / seeds.length,
        averageWinHpRatio: wins ? winRatios.reduce((a, b) => a + b, 0) / wins : 0,
      };
      expect(simulateStage(stageId, seeds.length, seeds[0])).toEqual(expected);
    },
  );

  it('M1.5：smart 策略每回合由 smartCommands 下令，与逐回合手动结算一致', () => {
    const setup = data.createStageSetup(data.loadTables(), '1-3');
    const battles = [7, 8, 9].map((seed) => {
      let state = createBattle(setup, seed);
      while (!state.result) state = resolveRound(state, smartCommands(state)).state;
      return state;
    });
    const report = simulateStage('1-3', 3, 7, 'smart');
    expect(report.policy).toBe('smart');
    expect(report.wins).toBe(battles.filter((s) => s.result === 'player').length);
    expect(report.averageRounds).toBe(battles.reduce((a, s) => a + s.round, 0) / 3);
  });

  it('M1.5：没有胜局时胜局剩余生命比例为 0', () => {
    mirrorMatch(9999);
    expect(simulateStage('1-1', 1).averageWinHpRatio).toBe(0);
  });

  it('同速一击定胜负时，胜率和剩余生命都按全部场次平均', () => {
    mirrorMatch(1);
    expect(simulateStage('1-1', 3, 4)).toMatchObject({
      wins: 2,
      losses: 1,
      draws: 0,
      winRate: 2 / 3,
      averageRemainingHp: 2 / 3,
      averageRounds: 1,
    });
  });

  it('battle-spec §10 平局单列，保留第 30 回合的我方生命', () => {
    mirrorMatch(9999);
    const report = simulateStage('1-1', 1);
    expect(report).toMatchObject({
      startSeed: 0,
      wins: 0,
      losses: 0,
      draws: 1,
      winRate: 0,
      averageRounds: 30,
    });
    expect(report.averageRemainingHp).toBeGreaterThan(0);
    expect(report.averageRemainingHp).toBeLessThan(9999);
  });

  it.each([0, -1, 1.5, NaN, Infinity, 0x100000001])('拒绝无效的运行场数 %s', (runs) => {
    expect(() => simulateStage('1-1', runs)).toThrow(RangeError);
  });

  it.each([-1, 0.5, Infinity, 0x100000000])('拒绝无效的起始种子 %s', (seed) => {
    expect(() => simulateStage('1-1', 1, seed)).toThrow(RangeError);
  });

  it('拒绝未知策略', () => {
    expect(() => simulateStage('1-1', 1, 0, 'greedy' as never)).toThrow('未知策略');
  });

  it('拒绝未知关卡', () => {
    expect(() => simulateStage('missing', 1)).toThrow('未知关卡');
  });
});
