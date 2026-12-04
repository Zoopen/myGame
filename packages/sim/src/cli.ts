import { parseArgs } from 'node:util';
import { simulateStage } from './simulate.ts';

function integerArgument(name: string, value: string) {
  if (!/^\d+$/.test(value)) throw new Error(`--${name} 需要十进制非负整数`);
  return Number(value);
}

try {
  const args = process.argv.slice(2);
  const { values } = parseArgs({
    args: args[0] === '--' ? args.slice(1) : args,
    options: {
      stage: { type: 'string', default: '1-3' },
      runs: { type: 'string', default: '1000' },
      seed: { type: 'string', default: '0' },
    },
  });
  const report = simulateStage(
    values.stage,
    integerArgument('runs', values.runs),
    integerArgument('seed', values.seed),
  );
  console.log(JSON.stringify(report));
  console.error(
    `关卡 ${report.stageId}，${report.runs} 场，起始种子 ${report.startSeed}。` +
      `${report.wins} 胜 ${report.losses} 负 ${report.draws} 平，胜率 ${(report.winRate * 100).toFixed(2)}%，` +
      `平均回合数 ${report.averageRounds.toFixed(2)}，我方平均剩余生命 ${report.averageRemainingHp.toFixed(2)}。`,
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  console.error('用法：pnpm sim -- --stage 1-3 --runs 1000 [--seed 0]');
  process.exitCode = 1;
}
