import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { simulateStage } from '../src/simulate.ts';

const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url));
const run = (...args: string[]) =>
  spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8' });

describe('M1 T9 / 架构 §6 无头模拟命令', () => {
  it('接受 pnpm 转发的参数，将完整 JSON 和中文摘要分别输出', () => {
    const result = run('--', '--stage', '1-1', '--runs', '1', '--seed', '42');
    expect(result.status, result.stderr).toBe(0);
    const report = simulateStage('1-1', 1, 42);
    expect(JSON.parse(result.stdout)).toEqual(report);
    expect(result.stderr).toContain(`胜率 ${(report.winRate * 100).toFixed(2)}%`);
    expect(result.stderr).toContain(`平均回合数 ${report.averageRounds.toFixed(2)}`);
    expect(result.stderr).toContain(`我方平均剩余生命 ${report.averageRemainingHp.toFixed(2)}`);
  });

  it('M1.5：--policy smart 使用聪明玩家策略并在摘要中注明', () => {
    const result = run('--stage', '1-1', '--runs', '2', '--policy', 'smart');
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual(simulateStage('1-1', 2, 0, 'smart'));
    expect(result.stderr).toContain('策略 smart');
  });

  it('无参数时复现里程碑示例的关卡与场数', () => {
    const result = run();
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      stageId: '1-3',
      runs: 1000,
      startSeed: 0,
      policy: 'auto',
    });
  });

  it.each([
    ['--runs', '0'],
    ['--runs', '1.5'],
    ['--runs'],
    ['--seed', '4294967296'],
    ['--seed', ''],
    ['--stage', '1-99'],
    ['--unknown'],
    ['--policy', 'greedy'],
  ])('错误输入 %j %j 退出失败并保持标准输出为空', (...args) => {
    const result = run(...args);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('用法');
  });
});
