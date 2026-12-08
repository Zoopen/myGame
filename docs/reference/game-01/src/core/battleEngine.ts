import { BOOK } from '../data/books'
import { STAGES, BOSS_NAMES, ENAMES, WOLF_COUNTER_SCALE, TIDE_SHELL } from '../data/stages'
import { SPEC, TRAITS, HERO_HEAL } from '../data/pets'
import { physicalPet, type createPetSystem } from './petSystem'
import { boss } from './progression'
import type { Action, Battle, BattleEvent, HitEvent, HitMove, Impact, RoundPlan, SaveData, Unit } from './types'
export const alive = (u: Unit) => u.hp > 0
export function createBattleEngine(save: SaveData, pets: ReturnType<typeof createPetSystem>) {
  const { petSkills, bondTotals } = pets
  function level() {
    return Math.min(9, save.clears + 1)
  }
  function hpStats(id: string, levelNumber = level()) {
    const bond = bondTotals(),
      hero = id === 'hero',
      companion = save.pets[id]
    const baseHP = hero
      ? 155 + 15 * (levelNumber - 1)
      : Math.round(((115 + 12 * (levelNumber - 1)) * companion.vit) / 90) +
        (id === 'turtle' ? TRAITS.turtleExtraHP : 0)
    const sharedHP = Math.round(baseHP * (1 + bond.hp / 100)) + bond.washes
    const hp =
      !hero && petSkills(id).includes('sturdy') ? Math.round(sharedHP * BOOK.sturdy.multiplier) : sharedHP
    const atk = hero
      ? 22 + 3 * (levelNumber - 1)
      : Math.round(((SPEC[id].base + (levelNumber - 1) * SPEC[id].growth) * companion.apt) / 90)
    return { hp, mp: hero ? 48 + 3 * levelNumber : 48 + 5 * levelNumber, atk }
  }
  function unit(id: string, st: { hp: number; atk: number; mp: number }): Unit {
    return {
      id,
      hp: st.hp,
      max: st.hp,
      mp: st.mp,
      cap: st.mp,
      atk: st.atk,
      firstPhysical: true,
      firstMagic: true,
    }
  }
  function newBattle(i: number): Battle {
    const row = STAGES[i],
      party: Record<string, Unit> = { hero: unit('hero', hpStats('hero')) }
    for (const id of Object.keys(save.pets)) party[id] = unit(id, hpStats(id))
    return {
      i,
      round: 0,
      active: save.active,
      tideShell: row.tideShell ? 'closed' : undefined,
      party,
      focus: 0,
      enemies: row.enemies.map((id, k) => ({
        ...unit(id, { hp: row.hp[k], mp: 0, atk: row.attack }),
        key: 'e' + k,
        name: boss(i) && k === 0 ? BOSS_NAMES[Math.floor(i / 3)] : ENAMES[id],
      })),
    }
  }
  function getUnit(battle: Battle, key: string): Unit {
    return key[0] === 'e' ? battle.enemies[Number(key.slice(1))] : battle.party[key]
  }
  function battleName(battle: Battle, k: string) {
    return k === 'hero'
      ? '行云'
      : k[0] === 'e'
      ? battle.enemies[Number(k.slice(1))].name
      : save.pets[k].name
  }

  function autoAction(battle: Battle): Action {
    const allies = [battle.party.hero, battle.party[battle.active]]
    return alive(allies[0]) &&
      allies[0].mp >= HERO_HEAL.cost &&
      allies.some((u) => alive(u) && u.hp / u.max < HERO_HEAL.autoBelow)
      ? 'heal'
      : 'slash'
  }
  function roundPlan(battle: Battle, action: Action, rng = Math.random): RoundPlan {
    // Resolve hits on a private copy. Playback applies the same events one by one.
    const simulated: Battle = {
      ...battle,
      party: Object.fromEntries(Object.entries(battle.party).map(([key, u]) => [key, { ...u }])),
      enemies: battle.enemies.map((e) => ({ ...e })),
    }
    const events: BattleEvent[] = [],
      companion = simulated.party[simulated.active],
      hero = simulated.party.hero,
      skills = petSkills(simulated.active),
      bond = bondTotals()
    const target = () =>
      alive(simulated.enemies[simulated.focus])
        ? simulated.enemies[simulated.focus]
        : simulated.enemies.find(alive)
    function restore(source: string, receiver: string, amount: number, label: string) {
      const u = getUnit(simulated, receiver)
      if (!alive(u)) return
      const n = Math.min(u.max - u.hp, amount)
      if (n) {
        u.hp += n
        events.push({ kind: 'heal', source, targets: [{ key: receiver, n }], label })
      }
    }
    let wolfReacted = false,
      petKills = 0
    function hit(
      source: string,
      keys: string[],
      power: number,
      label: string,
      move: HitMove = 'physical',
      petAttack = false,
      secondaryScale = 1
    ): HitEvent | undefined {
      const magic = move === 'magic'
      const allyAttack = source === companion.id || source === 'hero',
        targets: Impact[] = []
      const chance = allyAttack
        ? (bond.crit + (petAttack && skills.includes('crit') ? BOOK.crit.chancePoints : 0)) / 100
        : 0
      for (const key of keys) {
        const u = getUnit(simulated, key)
        if (!alive(u)) continue
        const crit = chance > 0 && rng() < chance,
          scale = targets.length ? secondaryScale : 1
        const guarded = key === 'hero' && alive(companion) && skills.includes('protect')
        const reduction = guarded
          ? BOOK.protect.incoming
          : key === companion.id && skills.includes('defense')
          ? BOOK.defense.incoming
          : 1
        const offense = allyAttack ? 1 + bond.damage / 100 : 1
        let shellEffect: Impact['shellEffect']
        let shellScale = 1
        if (petAttack && key === 'e0' && simulated.tideShell) {
          if (magic && simulated.tideShell === 'closed') {
            shellEffect = 'break'
            simulated.tideShell = 'open'
          } else if (!magic) {
            shellEffect = simulated.tideShell === 'closed' ? 'resist' : 'weak'
            shellScale = shellEffect === 'resist' ? TIDE_SHELL.closedPhysical : TIDE_SHELL.openPhysical
          }
        }
        const n = Math.min(
          u.hp,
          Math.max(1, Math.round(power * scale * offense * reduction * shellScale * (crit ? BOOK.crit.multiplier : 1)))
        )
        u.hp -= n
        targets.push({ key, n, crit, guarded, shellEffect })
        if (petAttack && !alive(u)) petKills++
      }
      if (!targets.length) return
      const event: HitEvent = { kind: 'hit', source, targets, label, magic, move }
      events.push(event)
      if (petAttack && skills.includes('drain'))
        restore(
          source,
          source,
          Math.max(1, Math.round(targets.reduce((a, t) => a + t.n, 0) * BOOK.drain.share)),
          '吸血'
        )
      if (petAttack && !magic && !wolfReacted && !skills.includes('sneak')) {
        const wolf = targets
          .map((t) => simulated.enemies[Number(t.key.slice(1))])
          .find((u) => u.id === 'wolf' && alive(u))
        if (wolf) {
          wolfReacted = true
          hit(wolf.key, [companion.id], wolf.atk * WOLF_COUNTER_SCALE, '反扑', 'counter')
        }
      }
      if (!allyAttack && label !== '反扑' && alive(companion) && skills.includes('reflect')) {
        const wound = targets.find((t) => t.key === companion.id),
          attacker = getUnit(simulated, source)
        if (wound && alive(attacker)) {
          const n = Math.min(attacker.hp, Math.max(1, Math.round(wound.n * BOOK.reflect.share)))
          attacker.hp -= n
          events.push({ kind: 'hit', source: companion.id, targets: [{ key: source, n }], label: '反震', move: 'reflect' })
        }
      }
      return event
    }
    if (action === 'heal' && alive(hero) && hero.mp >= HERO_HEAL.cost) {
      hero.mp -= HERO_HEAL.cost
      events.push({ kind: 'cast', source: 'hero', label: '甘露术', cost: HERO_HEAL.cost })
      for (const u of [hero, companion])
        restore('hero', u.id, Math.round(u.max * HERO_HEAL.restore), '甘露术')
    }
    if (alive(companion) && target()) {
      const magic = !physicalPet(companion.id) && companion.mp >= 4,
        physical = !magic
      if (magic) {
        companion.mp -= 4
        events.push({ kind: 'mana', source: companion.id, cost: 4 })
      }
      const strike = (power: number, label: string) => {
        const t = target()
        if (!t || !alive(companion)) return
        let keys = [t.key]
        if (magic && companion.id === 'deer') keys = simulated.enemies.filter(alive).map((e) => e.key)
        if (companion.id === 'otter') {
          const other = simulated.enemies.find((e) => e !== t && alive(e))
          if (other) keys.push(other.key)
        }
        return hit(
          companion.id,
          keys,
          power,
          label,
          magic ? 'magic' : companion.id === 'otter' ? 'shell' : 'physical',
          true,
          companion.id === 'otter' ? TRAITS.otterBounce : 1
        )
      }
      const first = strike(companion.atk, magic || physicalPet(companion.id) ? SPEC[companion.id].trait : '普攻')
      if (magic && alive(companion) && companion.id === 'shroom') {
        const injured = [companion, hero]
          .filter((u) => alive(u) && u.hp < u.max)
          .sort((left, right) => left.hp / left.max - right.hp / right.max)[0]
        if (injured)
          restore(companion.id, injured.id, Math.round(injured.max * TRAITS.mushroomHeal), '伞下甘露')
      }
      let second: HitEvent | undefined
      if (physical && skills.includes('combo') && (companion.firstPhysical || rng() < BOOK.combo.chance))
        second = strike(companion.atk * BOOK.combo.scale, '连击')
      if (magic && skills.includes('echo') && (companion.firstMagic || rng() < BOOK.echo.chance))
        second = strike(companion.atk * BOOK.echo.scale, '法连')
      if (first && second) {
        first.combo = 'first'
        second.combo = 'second'
      }
      const chaseTarget = target()
      if (petKills && alive(companion) && chaseTarget && skills.includes('pursuit'))
        hit(companion.id, [chaseTarget.key], companion.atk * BOOK.pursuit.scale, '追击', 'pursuit', true)
      if (physical) companion.firstPhysical = false
      else companion.firstMagic = false
    }
    const slashTarget = target()
    if (action !== 'heal' && action !== 'swap' && alive(hero) && slashTarget)
      hit('hero', [slashTarget.key], hero.atk, '斩击')
    simulated.enemies.filter(alive).forEach((e, k) => {
      const allies = [companion, hero].filter(alive)
      if (allies.length) {
        const to = allies[((simulated.round + k) % 3 === 0 ? 1 : 0) % allies.length]
        const ultimate = boss(simulated.i) && e.key === 'e0'
        hit(e.key, [to.id], e.atk, ultimate ? '破阵' : '撞击', ultimate ? 'boss' : 'physical')
      }
    })
    return { ev: events, firstPhysical: companion.firstPhysical, firstMagic: companion.firstMagic }
  }
  function applyEvent(battle: Battle, e: BattleEvent) {
    if ('cost' in e) getUnit(battle, e.source).mp -= e.cost
    if (!('targets' in e)) return
    for (const t of e.targets) {
      const u = getUnit(battle, t.key)
      u.hp += e.kind === 'heal' ? t.n : -t.n
      if (t.shellEffect === 'break') battle.tideShell = 'open'
    }
  }

  function beginRound(battle: Battle, action: Action | 'auto', summon?: string | null, rng = Math.random) {
    if (
      summon &&
      action === 'swap' &&
      battle.party[summon] &&
      alive(battle.party[summon]) &&
      alive(battle.party.hero)
    ) {
      battle.active = summon
      pets.deploy(summon)
    }
    battle.round++
    return roundPlan(battle, action === 'auto' ? autoAction(battle) : action, rng)
  }
  function finishRound(battle: Battle, plan: RoundPlan) {
    const companion = battle.party[battle.active]
    companion.firstPhysical = plan.firstPhysical
    companion.firstMagic = plan.firstMagic
    if (!battle.enemies.some(alive)) return 'victory'
    if (!alive(battle.party.hero) && !alive(companion)) return 'defeat'
    return 'continue'
  }
  function focus(battle: Battle, index: number) {
    if (!battle.enemies[index] || !alive(battle.enemies[index])) return false
    battle.focus = index
    return true
  }
  return {
    level,
    hpStats,
    newBattle,
    getUnit,
    battleName,
    autoAction,
    roundPlan,
    beginRound,
    finishRound,
    focus,
    applyEvent,
  }
}
