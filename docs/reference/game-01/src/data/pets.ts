export interface PetSpecies {
  name: string
  role: '物攻' | '法攻' | '群法'
  trait: string
  desc: string
  growth: number
  base: number
}
export const SPEC: Readonly<Record<string, PetSpecies>> = {
  fox: {
    name: '绒火狐',
    role: '物攻',
    trait: '焰爪',
    desc: '擅长单体追击，适合对付首领。',
    growth: 6,
    base: 37,
  },
  otter: {
    name: '抱贝獭',
    role: '物攻',
    trait: '回旋蚌壳',
    desc: '蚌壳击中目标后，会弹向另一名敌人，造成 55% 伤害。学会《连击》可接住蚌壳再抡一次。',
    growth: 6,
    base: 29,
  },
  turtle: {
    name: '青甲龟',
    role: '法攻',
    trait: '碧水弹',
    desc: '单体水法，体资高，能稳稳承伤。',
    growth: 6,
    base: 38,
  },
  shroom: {
    name: '赤伞菇',
    role: '法攻',
    trait: '甘露飞伞',
    desc: '掷出叶伞攻击一名敌人。每回合首次施法时，为伤势最重的同伴回复 12% 最大气血。',
    growth: 6,
    base: 32,
  },
  deer: {
    name: '望舒灵鹿',
    role: '群法',
    trait: '月华流光',
    desc: '月华同时击中所有敌人，擅长清理随从。',
    growth: 6,
    base: 33,
  },
}
export const FORM_LIST: readonly [string, boolean][] = [
  ['fox', false],
  ['fox', true],
  ['turtle', false],
  ['turtle', true],
  ['shroom', false],
  ['shroom', true],
  ['otter', false],
  ['otter', true],
  ['deer', false],
]

export const BONDS = {
  ordinary: { hp: 2, label: '全队气血 +2%' },
  mutant: { crit: 1, label: '全队暴击率 +1 个百分点' },
  divine: { damage: 3, label: '全队主动伤害 +3%' },
  hpPerWash: 1,
} as const
export const WASH = { firstFoxPity: 5, normalPity: 10, mutantChance: 0.1 } as const
export const TRAITS = { otterBounce: 0.55, mushroomHeal: 0.12, turtleExtraHP: 35 } as const
export const HERO_HEAL = { cost: 12, restore: 0.33, autoBelow: 0.4 } as const
export const DEER_COST = 6
