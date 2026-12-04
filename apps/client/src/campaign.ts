import { createBattle } from '@wanlinglu/battle-core';
import type { BattleResult } from '@wanlinglu/battle-core';
import { createStageSetup } from '@wanlinglu/data';
import type { Tables } from '@wanlinglu/data';

export class Campaign {
  private readonly tables: Tables;
  private index = 0;
  private won = false;
  private readonly unlocked: string[] = [];

  constructor(tables: Tables) {
    this.tables = tables;
  }

  get stage() {
    return this.tables.stages[this.index];
  }

  get nextStage() {
    return this.won ? this.tables.stages[this.index + 1] : undefined;
  }

  get complete() {
    return this.won && this.index === this.tables.stages.length - 1;
  }

  get unlockedSpecies(): readonly string[] {
    return this.unlocked;
  }

  start(seed: number) {
    this.won = false;
    return createBattle(createStageSetup(this.tables, this.stage.id), seed);
  }

  finish(result: BattleResult) {
    this.won = result === 'player';
    const newlyUnlocked: string[] = [];
    if (this.won) {
      for (const { stage, species } of this.tables.campaign.firstClearUnlocks) {
        if (stage !== this.stage.id || this.unlocked.includes(species)) continue;
        this.unlocked.push(species);
        newlyUnlocked.push(species);
      }
    }
    return newlyUnlocked;
  }

  advance() {
    if (!this.won) return false;
    this.index = this.complete ? 0 : this.index + 1;
    this.won = false;
    return true;
  }
}
