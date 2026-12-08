import {
  createGame,
  fresh,
  deserialize,
  serialize,
  SAVE_KEY,
  lastStage,
  type Battle,
  type BookId,
} from '../core/game'

let initial = fresh()
export let loadNote = ''
let storageOK = true
try {
  const raw = localStorage.getItem(SAVE_KEY)
  if (raw) {
    const loaded = deserialize(raw)
    initial = loaded.state
    if (loaded.migrated) {
      loadNote = '旧档灵契已点亮，阶段奖励已补发。'
      try {
        localStorage.setItem(SAVE_KEY, serialize(initial))
      } catch {
        storageOK = false
      }
    }
  }
} catch {
  loadNote = '存档读取失败，已打开新旅程。'
}

export let game = createGame(initial)
export let s = game.state
export const ui = {
  page: 'battle',
  selected: Math.min(s.clears, lastStage),
  care: s.active,
  tab: 'wash',
  slot: 0,
  book: 'combo' as BookId,
  battle: null as Battle | null,
  busy: false,
  logs: [] as string[],
  finished: false,
  epoch: 0,
}
export function resetSession() {
  game = createGame(fresh())
  s = game.state
}
export function persist() {
  try {
    localStorage.setItem(SAVE_KEY, serialize(s))
    storageOK = true
  } catch {
    storageOK = false
  }
}
export function storageAvailable() {
  return storageOK
}
