import { z } from 'zod';
import * as row from './rows.ts';

export const tablesSchema = z
  .strictObject({
    species: z.array(row.species).min(1),
    skills: z.array(row.skill).min(1),
    statuses: z.array(row.status).min(1),
    formations: z.array(row.formation).min(1),
    stages: z.array(row.stage).min(1),
    quality: z.array(row.quality).min(1),
    levels: z.array(row.experience).length(20),
    aiProfiles: z.array(row.aiProfile).min(1),
    campaign: row.campaign,
    pity: row.pity,
  })
  .superRefine((tables, ctx) => {
    function issue(path: (string | number)[], message: string) {
      ctx.addIssue({ code: 'custom', path, message });
    }

    function index(
      table: 'species' | 'skills' | 'statuses' | 'formations' | 'stages' | 'quality' | 'aiProfiles',
    ) {
      const ids = new Set<string>();
      tables[table].forEach(({ id }, i) => {
        if (ids.has(id)) issue([table, i, 'id'], '重复 ID：' + id);
        ids.add(id);
      });
      return ids;
    }

    function reference(ids: Set<string>, id: string, path: (string | number)[]) {
      if (!ids.has(id)) issue(path, '找不到引用：' + id);
    }

    const species = index('species');
    const skills = index('skills');
    const statuses = index('statuses');
    const aiProfiles = index('aiProfiles');
    const quality = index('quality');
    const stages = index('stages');
    index('formations');

    reference(aiProfiles, 'auto', ['aiProfiles']);
    tables.aiProfiles.forEach((profile, i) => {
      profile.priorities.forEach((rule, j) => {
        if (typeof rule.skill === 'string')
          reference(skills, rule.skill, ['aiProfiles', i, 'priorities', j, 'skill']);
      });
    });

    tables.species.forEach((unit, i) => {
      if (unit.skills[0] !== 'basic_attack')
        issue(['species', i, 'skills', 0], '首技能必须为 basic_attack');
      unit.skills.forEach((id, j) => reference(skills, id, ['species', i, 'skills', j]));
      if (unit.ai !== 'manual') reference(aiProfiles, unit.ai, ['species', i, 'ai']);
    });
    tables.skills.forEach((skill, i) => {
      skill.effects.forEach((effect, j) => {
        const path = ['skills', i, 'effects', j];
        if (effect.type === 'status') reference(statuses, effect.status, [...path, 'status']);
        if (effect.type === 'shield') reference(statuses, 'shield', path);
        if (effect.type === 'statMod') {
          const prefix = effect.stat.replace(/[A-Z]/g, (letter) => '_' + letter.toLowerCase());
          reference(statuses, prefix + (effect.modPermille < 0 ? '_down' : '_up'), path);
        }
      });
    });
    tables.stages.forEach((stage, i) => {
      const occupied = new Set<number>();
      stage.enemies.forEach((enemy, j) => {
        const path = ['stages', i, 'enemies', j];
        reference(species, enemy.species, [...path, 'species']);
        if (occupied.has(enemy.slot)) issue([...path, 'slot'], '关卡槽位重复');
        occupied.add(enemy.slot);
      });
    });
    const levels = new Set<number>();
    tables.levels.forEach(({ level }, i) => {
      if (levels.has(level)) issue(['levels', i, 'level'], '经验表等级重复');
      levels.add(level);
    });
    tables.campaign.initialParty.forEach((unit, i) => {
      const path = ['campaign', 'initialParty', i];
      reference(species, unit.species, [...path, 'species']);
      if (unit.quality) reference(quality, unit.quality, [...path, 'quality']);
    });
    tables.campaign.firstClearUnlocks.forEach((unlock, i) => {
      const path = ['campaign', 'firstClearUnlocks', i];
      reference(species, unlock.species, [...path, 'species']);
      reference(stages, unlock.stage, [...path, 'stage']);
    });
  });

export type Tables = z.infer<typeof tablesSchema>;
