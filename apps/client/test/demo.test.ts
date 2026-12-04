import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadTables } from '@wanlinglu/data';
import type { RoundEvent } from '@wanlinglu/battle-core';
import { createDemo, resolveDemoRound } from '../src/demo.ts';

it('T10 / 战斗 §11：青竹小径的演示与 T8 验收的逐事件黄金日志一致', () => {
  const file = new URL(
    '../../../packages/data/test/fixtures/stage-1-1-seed-42.jsonl',
    import.meta.url,
  );
  const expected = readFileSync(file, 'utf8')
    .trimEnd()
    .split('\n')
    .map((line) => JSON.parse(line));
  let state = createDemo(loadTables());
  const events: RoundEvent[] = [];
  while (!state.result) {
    const round = resolveDemoRound(state);
    events.push(...round.events);
    state = round.state;
  }
  expect(events).toEqual(expected);
});
