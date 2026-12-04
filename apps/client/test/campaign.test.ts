import { expect, it } from 'vitest';
import { createBattle, resolveRound } from '@wanlinglu/battle-core';
import { createStageSetup, loadTables } from '@wanlinglu/data';
import { Campaign } from '../src/campaign.ts';

it('T12 / 数据 §8：从第一关开始，只能在胜利后按表中顺序进入下一关', () => {
  const tables = loadTables();
  const campaign = new Campaign(tables);
  for (const [index, stage] of tables.stages.entries()) {
    expect(campaign.stage.id).toBe(stage.id);
    expect(campaign.advance()).toBe(false);
    for (const result of ['enemy', 'draw'] as const) {
      campaign.start(42);
      expect(campaign.finish(result)).toEqual([]);
      expect(campaign.nextStage).toBeUndefined();
      expect(campaign.complete).toBe(false);
      expect(campaign.advance()).toBe(false);
      expect(campaign.stage.id).toBe(stage.id);
    }
    campaign.start(43);
    campaign.finish('player');
    expect(campaign.nextStage).toEqual(tables.stages[index + 1]);
    expect(campaign.complete).toBe(index === tables.stages.length - 1);
    expect(campaign.advance()).toBe(true);
  }
  expect(campaign.stage.id).toBe('1-1');
  expect(campaign.advance()).toBe(false);
});

it('T12 / 数据 §8：再战或换关都用传入种子和完整初始队伍重新建战', () => {
  const tables = loadTables();
  const campaign = new Campaign(tables);
  const initial = campaign.start(42);
  expect(resolveRound(initial, [], { autoBattle: true }).state).not.toEqual(initial);
  campaign.finish('player');
  expect(campaign.start(43)).toEqual(createBattle(createStageSetup(tables, '1-1'), 43));
  expect(campaign.advance()).toBe(false);
  campaign.finish('player');
  campaign.advance();
  expect(campaign.start(42)).toEqual(createBattle(createStageSetup(tables, '1-2'), 42));
});

it('T12 / 数据 §8：玄龟仅在首领首胜时解锁，再战与重新闯关保留解锁记录', () => {
  const campaign = new Campaign(loadTables());
  for (let run = 0; run < 2; run++) {
    for (const stage of ['1-1', '1-2', '1-3']) {
      expect(campaign.stage.id).toBe(stage);
      campaign.start(42);
      expect(campaign.finish('player')).toEqual(run === 0 && stage === '1-3' ? ['xuangui'] : []);
      campaign.start(43);
      expect(campaign.finish('player')).toEqual([]);
      campaign.advance();
    }
    expect(campaign.unlockedSpecies).toEqual(['xuangui']);
  }
});
