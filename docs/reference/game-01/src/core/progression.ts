import { EXTRA_BOOKS, PRIZES, STAGES } from '../data/stages'
import { CHARMS, REFORGE } from '../data/charms'
import { BOOK } from '../data/books'
import { ENCOUNTERS } from '../data/stories'
import { DEER_COST } from '../data/pets'
import { pet } from './petSystem'
import type { SaveData } from './types'
export const num = (i: number) => Math.floor(i / 3) + 1 + '-' + ((i % 3) + 1)
export const boss = (i: number) => i % 3 === 2
export const lastStage = STAGES.length - 1
export function phaseLoot(i: number) {
  return EXTRA_BOOKS[i] || []
}
export function addPhaseRewards(state: SaveData, i: number, rng = Math.random) {
  for (const k of phaseLoot(i)) state.bag[k]++
  const definition = CHARMS[i]
  if (!definition) return
  const pair = definition.pair
  state.charms.push({
    id: i,
    owner: null,
    skills: i === REFORGE.dualStage ? [...pair] : [pair[Math.floor(rng() * pair.length)]],
    rolls: 0,
  })
  state.stones += REFORGE.bossStones
}
export function rewardList(i: number, first: boolean) {
  if (!first)
    return [
      { id: 'dan', name: '还童丹', qty: 1 },
      ...(boss(i) ? [{ id: 'stone', name: '洗符石', qty: 1 }] : []),
    ]
  const r = [
    { id: 'dan', name: '还童丹', qty: i === 0 ? 5 : 2 },
    { id: 'spirit', name: '神兽之灵', qty: 1 },
  ]
  const prize = PRIZES[i]
  if (prize) r.push({ id: 'book', name: '《' + BOOK[prize].name + '》', qty: 1 })
  for (const k of phaseLoot(i)) r.push({ id: 'book', name: '《' + BOOK[k].name + '》', qty: 1 })
  const charm = CHARMS[i]
  if (charm)
    r.push(
      { id: 'amulet', name: charm.name, qty: 1 },
      { id: 'stone', name: '洗符石', qty: REFORGE.bossStones }
    )
  if (i === 2) r.push({ id: 'paw', name: '青甲龟', qty: 1 })
  return r
}
export function grant(save: SaveData, i: number) {
  if (!Number.isInteger(i) || i < 0 || i > save.clears || !STAGES[i]) throw new RangeError('关卡尚未开放')
  const first = i === save.clears,
    items = rewardList(i, first)
  if (first) addPhaseRewards(save, i)
  else if (boss(i)) save.stones++
  save.dan += first ? (i === 0 ? 5 : 2) : 1
  if (first) {
    save.clears++
    save.spirits++
    const prize = PRIZES[i]
    if (prize) save.bag[prize]++
    if (i === 2) {
      save.pets.turtle = pet('turtle')
      save.forms.turtle = true
    }
  }
  return { first, items }
}

export function recruit(save: SaveData, id: keyof typeof ENCOUNTERS) {
  const q = ENCOUNTERS[id]
  if (save.clears < q.required || save.pets[id]) return false
  save.pets[id] = pet(id)
  save.forms[id] = true
  save.stones += q.stones
  save.spirits += q.spirits
  return true
}
export function redeem(save: SaveData) {
  if (save.spirits < DEER_COST || save.pets.deer) return false
  save.spirits -= DEER_COST
  save.pets.deer = { ...pet('deer'), apt: 100, vit: 100 }
  save.forms.deer = true
  return true
}
