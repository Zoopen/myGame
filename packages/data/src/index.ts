import aiProfiles from '../tables/ai_profiles.json' with { type: 'json' };
import campaign from '../tables/campaign.json' with { type: 'json' };
import formations from '../tables/formations.json' with { type: 'json' };
import levels from '../tables/levels.json' with { type: 'json' };
import pity from '../tables/pity.json' with { type: 'json' };
import quality from '../tables/quality.json' with { type: 'json' };
import skills from '../tables/skills.json' with { type: 'json' };
import species from '../tables/species.json' with { type: 'json' };
import stages from '../tables/stages.json' with { type: 'json' };
import statuses from '../tables/statuses.json' with { type: 'json' };
import { tablesSchema } from './schemas/index.ts';
import type { Tables } from './schemas/index.ts';
import type { BattleSetup, Side } from '@wanlinglu/battle-core';

export { tablesSchema };
export type { Tables } from './schemas/index.ts';

export function loadTables() {
  return tablesSchema.parse({
    aiProfiles,
    campaign,
    formations,
    levels,
    pity,
    quality,
    skills,
    species,
    stages,
    statuses,
  });
}

export function createStageSetup(
  tables: Tables,
  stageId: string,
  formationIds: Partial<Record<Side, string>> = {},
): BattleSetup {
  const stage = tables.stages.find((row) => row.id === stageId);
  if (!stage) throw new Error('未知关卡：' + stageId);
  return {
    tables,
    formationIds,
    player: tables.campaign.initialParty.map((unit, slot) => ({ ...unit, slot })),
    enemy: stage.enemies.map((unit) => ({ ...unit })),
  };
}
