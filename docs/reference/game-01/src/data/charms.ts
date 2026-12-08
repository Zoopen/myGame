import type { BookId } from './books'
export interface CharmDefinition {
  name: string
  pair: [BookId, BookId]
}
export const CHARMS: Readonly<Partial<Record<number, CharmDefinition>>> = {
  2: { name: '苍岩牙符', pair: ['sneak', 'pursuit'] },
  5: { name: '玄潭玉符', pair: ['sturdy', 'defense'] },
  8: { name: '望舒月符', pair: ['crit', 'protect'] },
}
export const REFORGE = { chance: 0.25, pity: 5, bossStones: 5, dualStage: 8 } as const
