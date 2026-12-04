import { createBattle, resolveRound } from '@wanlinglu/battle-core';
import type { BattleResult } from '@wanlinglu/battle-core';
import { createStageSetup, loadTables } from '@wanlinglu/data';
import { smartCommands } from './smart.ts';

export const policies = ['auto', 'smart'] as const;
export type Policy = (typeof policies)[number];

export interface SimulationReport {
  stageId: string;
  policy: Policy;
  runs: number;
  startSeed: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  averageRounds: number;
  averageRemainingHp: number;
  // M1.5：胜局结束时我方剩余生命合计 / 最大生命合计，在胜局间平均。
  averageWinHpRatio: number;
}

export function simulateStage(
  stageId: string,
  runs: number,
  startSeed = 0,
  policy: Policy = 'auto',
): SimulationReport {
  if (!policies.includes(policy)) throw new RangeError('未知策略：' + String(policy));
  if (!Number.isInteger(runs) || runs < 1 || runs > 0x100000000)
    throw new RangeError('模拟场数必须是 1 至 4294967296 的整数');
  if (startSeed !== startSeed >>> 0) throw new RangeError('起始种子必须是 32 位无符号整数');

  const setup = createStageSetup(loadTables(), stageId);
  const outcomes: Record<BattleResult, number> = { player: 0, enemy: 0, draw: 0 };
  let totalRounds = 0;
  let totalPlayerHp = 0;
  let totalWinHpRatio = 0;
  for (let i = 0; i < runs; i++) {
    let state = createBattle(setup, (startSeed + i) >>> 0);
    while (!state.result) {
      state =
        policy === 'smart'
          ? resolveRound(state, smartCommands(state)).state
          : resolveRound(state, [], { autoBattle: true }).state;
    }
    outcomes[state.result]++;
    totalRounds += state.round;
    let hp = 0;
    let maxHp = 0;
    for (const unit of state.units) {
      if (unit.side !== 'player') continue;
      hp += unit.hp;
      maxHp += unit.stats.maxHp;
    }
    totalPlayerHp += hp;
    if (state.result === 'player') totalWinHpRatio += hp / maxHp;
  }
  return {
    stageId,
    policy,
    runs,
    startSeed,
    wins: outcomes.player,
    losses: outcomes.enemy,
    draws: outcomes.draw,
    winRate: outcomes.player / runs,
    averageRounds: totalRounds / runs,
    averageRemainingHp: totalPlayerHp / runs,
    averageWinHpRatio: outcomes.player ? totalWinHpRatio / outcomes.player : 0,
  };
}
