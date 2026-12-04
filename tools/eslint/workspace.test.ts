import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint();

describe('architecture §3–4 包边界与确定性', () => {
  it.each([
    ['packages/battle-core', 'Math.random()', 'no-restricted-properties'],
    ['packages/battle-core', 'Date.now()', 'no-restricted-properties'],
    ['packages/battle-core', 'performance.now()', 'no-restricted-properties'],
    ['packages/battle-core', "import 'node:fs'", 'workspace/imports'],
    ['packages/battle-core', "import 'zod'", 'workspace/imports'],
    ['packages/battle-core', "import '../../data/src/index.ts'", 'workspace/imports'],
    ['packages/data', "import '@wanlinglu/battle-core'", 'workspace/imports'],
    ['packages/data', "export * from '@wanlinglu/client'", 'workspace/imports'],
    ['packages/sim', "import('../../../apps/client/src/index.ts')", 'workspace/imports'],
    ['apps/client', "import '@wanlinglu/sim'", 'workspace/imports'],
  ])('拦截 %s 中的 %s', async (owner, code, rule) => {
    const [result] = await eslint.lintText(code, { filePath: owner + '/src/probe.ts' });
    expect(result.messages.map((message) => message.ruleId)).toContain(rule);
  });

  it.each([
    ['packages/battle-core', "import './local.ts'"],
    ['packages/data', "export type { Stats } from '@wanlinglu/battle-core'"],
    ['packages/data', "import 'zod'"],
    ['packages/sim', "import '@wanlinglu/data'"],
    ['apps/client', "import '@wanlinglu/battle-core'"],
  ])('允许 %s 中的 %s', async (owner, code) => {
    const [result] = await eslint.lintText(code, { filePath: owner + '/src/probe.ts' });
    expect(result.messages).toEqual([]);
  });
});
