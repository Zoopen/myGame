import { expect, it } from 'vitest';
import { simulateStage } from '../src/simulate.ts';

it.each([
  ['1-1', 0.95, 1],
  ['1-2', 0.85, 1],
  ['1-3', 0.5, 0.8],
] as const)('M1 §1 / T12：正式初始队伍在 %s 的千场自动胜率达标', (stage, min, max) => {
  const { winRate } = simulateStage(stage, 1000);
  expect(winRate).toBeGreaterThanOrEqual(min);
  expect(winRate).toBeLessThanOrEqual(max);
});
