import type { BookId } from './books'
export const EXTRA_BOOKS: Readonly<Partial<Record<number, BookId[]>>> = {
  0: ['defense'],
  1: ['sneak'],
  2: ['reflect'],
  3: ['sturdy'],
  4: ['pursuit'],
  5: ['protect'],
}
export const CHAPTER = ['青岚山境', '听雨泽国', '望舒云岭', '灯渡长街']

export interface Stage {
  name: string
  enemies: string[]
  hp: number[]
  attack: number
  tideShell?: true
}
export const STAGES: readonly Stage[] = [
  { name: '青竹小径', enemies: ['sprout', 'shroom'], hp: [54, 46], attack: 12 },
  { name: '松风石桥', enemies: ['shroom', 'sprout'], hp: [69, 65], attack: 15 },
  { name: '苍岩古祠', enemies: ['wolf'], hp: [332], attack: 44 },
  { name: '芦花浅渡', enemies: ['sprout', 'shroom'], hp: [91, 89], attack: 20 },
  { name: '烟波栈道', enemies: ['shroom', 'sprout'], hp: [96, 102], attack: 23 },
  { name: '沉璧寒潭', enemies: ['turtle'], hp: [413], attack: 52, tideShell: true },
  { name: '流霞古道', enemies: ['shroom', 'sprout', 'shroom'], hp: [138, 142, 95], attack: 22 },
  { name: '云间松台', enemies: ['wolf', 'sprout'], hp: [183, 158], attack: 31 },
  { name: '望舒天门', enemies: ['wolf', 'shroom', 'sprout'], hp: [339, 99, 104], attack: 35 },
  { name: '河灯埠头', enemies: ['shroom', 'sprout'], hp: [198, 160], attack: 25 },
]
export const ENAMES: Readonly<Record<string, string>> = {
  sprout: '青芽灵',
  shroom: '赤伞菇',
  wolf: '苍岩狼',
  turtle: '玄潭灵龟',
}
export const PRIZES: readonly (BookId | null)[] = [
  null,
  'combo',
  null,
  null,
  'drain',
  'echo',
  null,
  'crit',
  null,
]
export const BOSS_NAMES = ['苍岩狼王', '玄潭灵龟', '望舒山君']
export const BOSS_ART = ['wolf', 'turtleLord', 'moonLord']
export const otterStage = 9
export const WOLF_COUNTER_SCALE = 0.25
export const TIDE_SHELL = { closedPhysical: 0.5, openPhysical: 1.5 } as const
