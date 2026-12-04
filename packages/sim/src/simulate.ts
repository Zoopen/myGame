import { createBattle, resolveRound } from '@wanlinglu/battle-core';
import type { BattleResult } from '@wanlinglu/battle-core';
import { createStageSetup, loadTables } from '@wanlinglu/data';

export interface SimulationReport {
  stageId: string;
  runs: number;
  startSeed: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  averageRounds: number;
  averageRemainingHp: number;
}

export function simulateStage(stageId: string, runs: number, startSeed = 0): SimulationReport {
  if (!Number.isInteger(runs) || runs < 1 || runs > 0x100000000)
    throw new RangeError('模拟场数必须是 1 至 4294967296 的整数');
  if (startSeed !== startSeed >>> 0) throw new RangeError('起始种子必须是 32 位无符号整数');

  const setup = createStageSetup(loadTables(), stageId);
  const outcomes: Record<BattleResult, number> = { player: 0, enemy: 0, draw: 0 };
  let totalRounds = 0;
  let totalPlayerHp = 0;
  for (let i = 0; i < runs; i++) {
    let state = createBattle(setup, (startSeed + i) >>> 0);
    while (!state.result) state = resolveRound(state, [], { autoBattle: true }).state;
    outcomes[state.result]++;
    totalRounds += state.round;
    for (const unit of state.units) {
      if (unit.side === 'player') totalPlayerHp += unit.hp;
    }
  }
  return {
    stageId,
    runs,
    startSeed,
    wins: outcomes.player,
    losses: outcomes.enemy,
    draws: outcomes.draw,
    winRate: outcomes.player / runs,
    averageRounds: totalRounds / runs,
    averageRemainingHp: totalPlayerHp / runs,
  };
}
