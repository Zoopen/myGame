// UI 与未来引擎适配器共用的入口。每个实例持有一份独立存档。
import { createPetSystem } from './petSystem'
import { createBattleEngine } from './battleEngine'
import { grant, recruit, redeem } from './progression'
import type { SaveData } from './types'
import type { ENCOUNTERS } from '../data/stories'
export * from './types'
export * from './saveManager'
export { alive } from './battleEngine'
export { physicalPet, acceptsBook, bondLabel } from './petSystem'
export { boss, num, lastStage, rewardList, phaseLoot } from './progression'
export { SPEC, FORM_LIST, WASH, DEER_COST } from '../data/pets'
export { BOOK, BUILDS, type BookId } from '../data/books'
export { CHARMS, REFORGE } from '../data/charms'
export { CHAPTER, STAGES, PRIZES, otterStage, BOSS_ART } from '../data/stages'
export { FOLIO, ENCOUNTERS } from '../data/stories'

export function createGame(state: SaveData) {
  const pets = createPetSystem(state)
  return {
    state,
    ...pets,
    ...createBattleEngine(state, pets),
    grant: (stage: number) => grant(state, stage),
    recruit: (id: keyof typeof ENCOUNTERS) => recruit(state, id),
    redeem: () => redeem(state),
    setAuto: (on: boolean) => {
      state.auto = on
    },
    toggleSpeed: () => {
      state.speed = state.speed === 1 ? 2 : 1
    },
    toggleSound: () => {
      state.sound = !state.sound
    },
  }
}
