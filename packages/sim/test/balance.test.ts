import { expect, it } from 'vitest';
import { simulateStage } from '../src/simulate.ts';

// M1 §1 / T12 与 M1.5 的胜率目标：[关卡, 策略, 最低胜率, 最高胜率, 胜局最低剩余生命比例]
it.each([
  ['1-1', 'auto', 0.95, 1, 0],
  ['1-2', 'auto', 0.85, 1, 0],
  ['1-3', 'auto', 0.5, 0.8, 0],
  ['1-1', 'smart', 0.95, 1, 0],
  ['1-2', 'smart', 0.85, 1, 0],
  ['1-3', 'smart', 0.85, 1, 0.25],
] as const)('M1.5：正式初始队伍在 %s 用 %s 打千场达标', (stage, policy, min, max, winHp) => {
  const report = simulateStage(stage, 1000, 0, policy);
  expect(report.winRate).toBeGreaterThanOrEqual(min);
  expect(report.winRate).toBeLessThanOrEqual(max);
  expect(report.averageWinHpRatio).toBeGreaterThanOrEqual(winHp);
});
