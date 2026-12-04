import { z } from 'zod';

const integer = z.int().nonnegative();
const positive = z.int().positive();
const permille = integer.max(3000);
const signedPermille = z.int().min(-3000).max(3000);
const chance = integer.max(1000);
export const id = z.string().regex(/^[a-z][a-z0-9_]*$/);
const stageId = z.string().regex(/^[1-9]\d*-[1-9]\d*$/);
const name = z
  .string()
  .trim()
  .regex(/\p{Script=Han}/u, '名称须包含中文');
const element = z.enum(['metal', 'wood', 'water', 'fire', 'earth', 'none']);
const level = positive.max(20);
const stats = z.strictObject({
  maxHp: integer,
  maxMp: integer,
  atk: integer,
  matk: integer,
  def: integer,
  mdef: integer,
  spd: integer,
  crit: integer,
});

export const species = z.strictObject({
  id,
  name,
  element,
  role: z.string().trim().min(1),
  base: stats,
  growthX10: stats,
  skills: z.array(id).min(1),
  ai: id,
  isBoss: z.boolean().optional(),
});

const effect = z.discriminatedUnion('type', [
  z
    .strictObject({
      type: z.literal('status'),
      status: id,
      chancePermille: chance,
      duration: positive,
      stacks: positive.optional(),
    })
    .refine((effect) => effect.status !== 'burn' || (effect.stacks ?? 1) === 1, {
      path: ['stacks'],
      message: '灼烧每次只能施加 1 层',
    }),
  z.strictObject({ type: z.literal('shield'), pctPermille: permille, duration: positive }),
  z.strictObject({
    type: z.literal('statMod'),
    stat: stats.keyof(),
    modPermille: signedPermille,
    duration: positive,
  }),
]);
export const skill = z
  .strictObject({
    id,
    name,
    element,
    kind: z.enum(['attack', 'heal', 'support']),
    damageType: z.enum(['physical', 'magic']).optional(),
    range: z.enum(['melee', 'ranged']).optional(),
    target: z.enum(['enemySingle', 'enemyAll', 'allySingle', 'allyAll', 'self', 'allyLowestHp']),
    powerPermille: permille,
    mpCost: integer,
    cooldown: integer,
    effects: z.array(effect),
  })
  .superRefine((row, ctx) => {
    if (row.kind === 'attack') {
      for (const field of ['damageType', 'range'] as const) {
        if (!row[field])
          ctx.addIssue({ code: 'custom', path: [field], message: '攻击技能必须指定此字段' });
      }
    }
    if (row.kind === 'heal' && (row.target === 'enemySingle' || row.target === 'enemyAll')) {
      ctx.addIssue({ code: 'custom', path: ['target'], message: '治疗目标必须为友方' });
    }
  });

export const status = z
  .strictObject({
    id,
    kind: z.enum(['control', 'buff', 'debuff', 'dot', 'protect']),
    durationUnit: z.enum(['rounds', 'actions']),
    maxStacks: positive,
    dotRatioPermille: permille.optional(),
  })
  .refine((row) => row.id !== 'burn' || row.dotRatioPermille !== undefined, {
    path: ['dotRatioPermille'],
    message: '灼烧状态须指定持续伤害系数',
  });
const ranks = z.strictObject({ front: permille, back: permille });
export const formation = z.strictObject({
  id,
  name,
  dealtPermille: ranks,
  takenPermille: ranks,
  spdModPermille: signedPermille,
});
export const stage = z.strictObject({
  id: stageId,
  name,
  enemies: z
    .array(z.strictObject({ species: id, level, slot: integer.max(4) }))
    .min(1)
    .max(5),
  expPerEnemy: integer,
});
export const quality = z.strictObject({ id, name, permille });
export const experience = z.strictObject({ level, expToNext: positive });
const aiTarget = z.enum(['lowestHpPct', 'frontFirst', 'random']);
export const aiProfile = z.strictObject({
  id,
  priorities: z.array(
    z.strictObject({
      skill: z.union([id, z.strictObject({ select: z.enum(['firstHeal', 'strongestAttack']) })]),
      allyHpBelowPermille: chance.optional(),
      target: aiTarget,
    }),
  ),
  fallbackTarget: aiTarget,
});
export const campaign = z.strictObject({
  initialParty: z
    .array(z.strictObject({ species: id, level, quality: id.optional() }))
    .min(1)
    .max(5),
  firstClearUnlocks: z.array(z.strictObject({ stage: stageId, species: id })),
});
export const pity = z.strictObject({
  capture: z.strictObject({ baseChancePermille: chance, failBonusPermille: chance }),
  wash: z.strictObject({
    mutantChancePermille: chance,
    pityCount: positive,
    starterPityCount: positive,
  }),
  enhance: z.strictObject({ pityPoints: positive }),
  charmReforge: z.strictObject({ chancePermille: chance, pityCount: positive }),
});
