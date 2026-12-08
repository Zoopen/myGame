export interface Book {
  name: string
  desc: string
  requirement?: 'physical' | 'magic'
  chance?: number
  chancePoints?: number
  multiplier?: number
  scale?: number
  share?: number
  incoming?: number
}
export const BOOK = {
  combo: {
    chance: 0.55,
    scale: 0.72,
    requirement: 'physical',
    name: '连击',
    desc: '物理普攻首回合必追击，之后有 55% 概率再打一次，第二击造成 72% 伤害。',
  },
  crit: {
    chancePoints: 30,
    multiplier: 1.75,
    name: '必杀',
    desc: '暴击率增加 30 个百分点。物攻和法术都能造成 1.75 倍暴击。',
  },
  sneak: { requirement: 'physical', name: '偷袭', desc: '物攻命中时避开苍岩狼类的反扑。' },
  pursuit: {
    scale: 0.7,
    requirement: 'physical',
    name: '追击',
    desc: '本回合以宠物主动攻击击倒敌人后，追加一次 70% 威力的单体普攻，每回合一次。',
  },
  reflect: {
    share: 0.35,
    name: '反震',
    desc: '承受敌方主动攻击并存活时，对攻击者反震本次实际损血的 35%。',
  },
  drain: { share: 0.3, name: '吸血', desc: '主动攻击命中，回复实际伤害的 30%，至少 1 点。' },
  sturdy: { multiplier: 1.2, name: '强壮', desc: '佩戴者的气血上限额外增加 20%。' },
  defense: { incoming: 0.8, name: '防御', desc: '佩戴者受到的攻击伤害降低 20%。' },
  echo: {
    chance: 0.5,
    scale: 0.65,
    requirement: 'magic',
    name: '法连',
    desc: '首次施法必连，之后每回合有 50% 概率再施法一次，第二发为 65% 威力。',
  },
  protect: { incoming: 0.75, name: '护主', desc: '出战宠存活期间，主角受到的攻击伤害降低 25%。' },
} as const satisfies Record<string, Book>
export type BookId = keyof typeof BOOK
export interface Build {
  name: string
  type?: 'physical' | 'magic'
  skills: BookId[]
}
export const BUILDS: Readonly<Record<string, Build>> = {
  burst: { name: '连击爆发', type: 'physical', skills: ['combo', 'crit', 'sneak', 'pursuit'] },
  tank: { name: '反击耐攻', skills: ['reflect', 'drain', 'sturdy', 'defense'] },
  spell: { name: '法术群攻／功能', type: 'magic', skills: ['echo', 'crit', 'protect'] },
}
