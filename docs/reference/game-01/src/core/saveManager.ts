import { BOOK, type BookId } from '../data/books'
import { STAGES } from '../data/stages'
import { ENCOUNTERS } from '../data/stories'
import { pet } from './petSystem'
import { addPhaseRewards } from './progression'
import type { LegacySave, SaveData } from './types'

export const SAVE_KEY = 'shanhai-lingqi-offline-v1'
const emptyBag = () => Object.fromEntries(Object.keys(BOOK).map((k) => [k, 0])) as Record<BookId, number>

export function fresh(): SaveData {
  return {
    version: 2,
    stones: 0,
    washes: 0,
    charms: [],
    clears: 0,
    dan: 0,
    spirits: 0,
    active: 'fox',
    pets: { fox: pet('fox') },
    bag: emptyBag(),
    forms: { fox: true },
    speed: 1,
    auto: false,
  }
}
function upgrade(old: LegacySave): SaveData {
  const s: SaveData = {
    ...old,
    version: 2,
    stones: 0,
    charms: [],
    washes: 0,
    bag: { ...emptyBag(), ...old.bag },
  }
  for (let i = 0; i < s.clears; i++) addPhaseRewards(s, i)
  for (const [id, q] of Object.entries(ENCOUNTERS)) if (s.pets[id]) s.stones += q.stones
  // 旧档未记录重游次数，只能恢复能够证实的洗炼次数下限。
  const income = s.clears ? 5 + 2 * (s.clears - 1) : 0
  const counters = Object.entries(s.pets).reduce(
    (n, [id, p]) =>
      n +
      p.dry +
      Number(!!(p.mut || p.preview?.mut || s.forms[id + 'Mut'] || (id === 'fox' && !p.starter))),
    0
  )
  s.washes = Math.max(0, income - s.dan, counters)
  return s
}
export function deserialize(raw: string): { state: SaveData; migrated: boolean } {
  const v = JSON.parse(raw) as LegacySave | SaveData | null
  if (
    !v ||
    (v.version !== 1 && v.version !== 2) ||
    !Number.isInteger(v.clears) ||
    v.clears < 0 ||
    v.clears > STAGES.length ||
    !v.pets?.fox ||
    !v.pets[v.active] ||
    !v.bag ||
    !v.forms
  )
    throw new Error('存档格式无效')
  if (v.version === 1) return { state: upgrade(v), migrated: true }
  if (!Array.isArray(v.charms) || !Number.isInteger(v.stones) || !Number.isInteger(v.washes))
    throw new Error('存档资源无效')
  return { state: v, migrated: false }
}
export function serialize(state: SaveData) {
  return JSON.stringify(state)
}
