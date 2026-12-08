import type { HitMove, ShellEffect } from '../data/battleMoves'
export type { HitMove } from '../data/battleMoves'
import type { BookId } from '../data/books'

export interface WashResult {
  mut: boolean
  apt: number
  vit: number
}
export interface PetState extends WashResult {
  name: string
  slots: (BookId | null)[]
  dry: number
  starter: boolean
  preview: WashResult | null
}
export interface CharmState {
  id: number
  owner: string | null
  skills: BookId[]
  rolls: number
}
export interface SaveData {
  version: 2
  clears: number
  dan: number
  spirits: number
  stones: number
  washes: number
  active: string
  pets: Record<string, PetState>
  bag: Record<BookId, number>
  forms: Record<string, boolean>
  charms: CharmState[]
  speed: 1 | 2
  auto: boolean
  sound?: boolean
}
export type LegacySave = Omit<SaveData, 'version' | 'stones' | 'washes' | 'charms' | 'bag'> & {
  version: 1
  bag: Partial<SaveData['bag']>
}
export interface Unit {
  id: string
  hp: number
  max: number
  mp: number
  cap: number
  atk: number
  firstPhysical: boolean
  firstMagic: boolean
}
export interface Enemy extends Unit {
  key: string
  name: string
}
export interface Battle {
  i: number
  round: number
  focus: number
  active: string
  party: Record<string, Unit>
  enemies: Enemy[]
  tideShell?: 'closed' | 'open'
}
export interface Impact {
  key: string
  n: number
  crit?: boolean
  guarded?: boolean
  shellEffect?: ShellEffect
}
export interface HitEvent {
  kind: 'hit'
  source: string
  label: string
  move: HitMove
  magic?: boolean
  combo?: 'first' | 'second'
  targets: Impact[]
}
export type BattleEvent =
  | HitEvent
  | { kind: 'heal'; source: string; label: string; targets: Impact[] }
  | { kind: 'cast'; source: string; label: string; cost: number }
  | { kind: 'mana'; source: string; cost: number }
export type Action = 'slash' | 'heal' | 'swap'
export interface RoundPlan {
  ev: BattleEvent[]
  firstPhysical: boolean
  firstMagic: boolean
}
