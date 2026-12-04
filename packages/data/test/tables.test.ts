import { describe, expect, it } from 'vitest';
import { loadTables, tablesSchema } from '../src/index.ts';
import type { Tables } from '../src/index.ts';

describe('data-spec §2–9 初版配置', () => {
  it('载入完整的物种、技能、状态、阵型、关卡与成长配置', () => {
    const data = loadTables();
    expect(data.species).toHaveLength(13);
    expect(data.skills).toHaveLength(10);
    expect(data.statuses).toHaveLength(5);
    expect(data.formations).toHaveLength(4);
    expect(data.stages.map((s) => s.id)).toEqual(['1-1', '1-2', '1-3']);
    expect(data.quality.map((q) => q.permille)).toEqual([900, 1000, 1100, 1200]);
    expect(data.levels).toHaveLength(20);
    expect(data.levels[19]).toEqual({ level: 20, expToNext: 21971 });
    expect(data.pity.wash.starterPityCount).toBe(5);
    expect(data.campaign.initialParty.map((p) => p.species)).toEqual(['hero_wayfarer', 'jiuweihu']);
    expect(data.campaign.firstClearUnlocks).toEqual([{ stage: '1-3', species: 'xuangui' }]);
    expect(data.formations.find((f) => f.id === 'turtle')?.spdModPermille).toBe(-50);
  });
});

type BadCase = [string, (tables: Tables) => void, string];
const invalid: BadCase[] = [
  [
    '战斗 §9 AI 优先项引用不存在的技能',
    (d) => {
      d.aiProfiles[0].priorities = [{ skill: 'missing_skill', target: 'frontFirst' }];
    },
    'aiProfiles.0.priorities.0.skill',
  ],
  [
    '战斗 §9 AI 治疗条件超过满血',
    (d) => {
      d.aiProfiles[0].priorities = [
        { skill: 'leaf_umbrella', allyHpBelowPermille: 1001, target: 'lowestHpPct' },
      ];
    },
    'aiProfiles.0.priorities.0.allyHpBelowPermille',
  ],
  [
    '战斗 §9 缺少玩家自动战斗档案',
    (d) => {
      d.aiProfiles = d.aiProfiles.filter((p) => p.id !== 'auto');
    },
    'aiProfiles',
  ],
  [
    '战斗 §7 灼烧单次施加多层',
    (d) => {
      d.skills[0].effects.push({
        type: 'status',
        status: 'burn',
        duration: 3,
        chancePermille: 1000,
        stacks: 3,
      });
    },
    'skills.0.effects.0.stacks',
  ],
  [
    '战斗 §6、数据 §6 灼烧缺少持续伤害系数',
    (d) => {
      delete d.statuses.find((s) => s.id === 'burn')!.dotRatioPermille;
    },
    'statuses.3.dotRatioPermille',
  ],
  [
    '属性效果引用的减益未登记',
    (d) => {
      d.skills[0].effects.push({ type: 'statMod', stat: 'spd', modPermille: -50, duration: 1 });
    },
    'skills.0.effects.0',
  ],
  [
    '缺少中文名称',
    (d) => {
      d.species[0].name = 'Wayfarer';
    },
    'species.0.name',
  ],
  [
    '重复 ID',
    (d) => {
      d.species[1].id = d.species[0].id;
    },
    'species.1.id',
  ],
  [
    '非规范 ID',
    (d) => {
      d.species[0].id = 'Bad ID';
    },
    'species.0.id',
  ],
  [
    '首技能错误',
    (d) => {
      d.species[1].skills.reverse();
    },
    'species.1.skills.0',
  ],
  [
    '未知技能',
    (d) => {
      d.species[0].skills.push('unknown');
    },
    'species.0.skills.2',
  ],
  [
    '未知 AI',
    (d) => {
      d.species[0].ai = 'unknown';
    },
    'species.0.ai',
  ],
  [
    '未知状态',
    (d) => {
      d.skills[0].effects.push({
        type: 'status',
        status: 'unknown',
        duration: 2,
        chancePermille: 350,
      });
    },
    'skills.0.effects.0.status',
  ],
  [
    '缺少攻击类型',
    (d) => {
      delete d.skills[0].damageType;
    },
    'skills.0.damageType',
  ],
  [
    '缺少攻击距离',
    (d) => {
      delete d.skills[0].range;
    },
    'skills.0.range',
  ],
  [
    '敌方治疗目标',
    (d) => {
      d.skills[0].kind = 'heal';
    },
    'skills.0.target',
  ],
  [
    '小数基础值',
    (d) => {
      d.species[0].base.atk = 2.5;
    },
    'species.0.base.atk',
  ],
  [
    '负成长值',
    (d) => {
      d.species[0].growthX10.spd = -1;
    },
    'species.0.growthX10.spd',
  ],
  [
    '过大倍率',
    (d) => {
      d.skills[0].powerPermille = 3001;
    },
    'skills.0.powerPermille',
  ],
  [
    '重复槽位',
    (d) => {
      d.stages[0].enemies[1].slot = 0;
    },
    'stages.0.enemies.1.slot',
  ],
  [
    '越界槽位',
    (d) => {
      d.stages[0].enemies[0].slot = 5;
    },
    'stages.0.enemies.0.slot',
  ],
  [
    '空关卡',
    (d) => {
      d.stages[0].enemies = [];
    },
    'stages.0.enemies',
  ],
  [
    '超过五只敌人',
    (d) => {
      d.stages[0].enemies = Array(6).fill(d.stages[0].enemies[0]);
    },
    'stages.0.enemies',
  ],
  [
    '等级越界',
    (d) => {
      d.stages[0].enemies[0].level = 21;
    },
    'stages.0.enemies.0.level',
  ],
  [
    '未知物种',
    (d) => {
      d.stages[0].enemies[0].species = 'unknown';
    },
    'stages.0.enemies.0.species',
  ],
  [
    '重复经验等级',
    (d) => {
      d.levels[1].level = 1;
    },
    'levels.1.level',
  ],
  [
    '初始品质不存在',
    (d) => {
      d.campaign.initialParty[1].quality = 'unknown';
    },
    'campaign.initialParty.1.quality',
  ],
  [
    '解锁关卡不存在',
    (d) => {
      d.campaign.firstClearUnlocks[0].stage = '9-9';
    },
    'campaign.firstClearUnlocks.0.stage',
  ],
];

describe('data-spec §1 与 §10 拒绝错误数据并定位字段', () => {
  it.each(invalid)('%s', (_, change, path) => {
    const tables = loadTables();
    change(tables);
    const result = tablesSchema.safeParse(tables);
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path.join('.'))).toContain(path);
  });
});
