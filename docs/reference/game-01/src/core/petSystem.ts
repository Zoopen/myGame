import { SPEC, FORM_LIST, BONDS, WASH } from '../data/pets'
import { BOOK, BUILDS, type BookId } from '../data/books'
import { CHARMS, REFORGE } from '../data/charms'
import type { PetState, SaveData, CharmState } from './types'
export const physicalPet = (id: string) => SPEC[id].role === '物攻'
export function acceptsBook(id: string, k: BookId) {
  const book = BOOK[k]
  if (!('requirement' in book)) return true
  return book.requirement === 'physical' ? physicalPet(id) : !physicalPet(id)
}
export function pet(id: string): PetState {
  return {
    name: SPEC[id].name,
    mut: false,
    apt: id === 'fox' ? 78 : 92,
    vit: id === 'turtle' ? 99 : 85,
    slots: [null, null],
    dry: 0,
    starter: id === 'fox',
    preview: null,
  }
}
export function bondLabel(id: string, variant: boolean) {
  return id === 'deer' ? BONDS.divine.label : variant ? BONDS.mutant.label : BONDS.ordinary.label
}
export function createPetSystem(save: SaveData) {
  function bondTotals(state = save) {
    let hp = 0,
      crit = 0,
      damage = 0
    for (const [id, variant] of FORM_LIST) {
      if (!state.forms[id + (variant ? 'Mut' : '')]) continue
      if (id === 'deer') damage += BONDS.divine.damage
      else if (variant) crit += BONDS.mutant.crit
      else hp += BONDS.ordinary.hp
    }
    return { hp, crit, damage, washes: state.washes * BONDS.hpPerWash }
  }

  function equippedCharm(id: string) {
    return save.charms.find((c) => c.owner === id)
  }
  function petSkills(id: string) {
    return [
      ...new Set(
        [...save.pets[id].slots, ...(equippedCharm(id)?.skills || [])].filter(
          (k): k is BookId => k !== null && acceptsBook(id, k)
        )
      ),
    ]
  }
  function wearCharm(charm: CharmState, id: string | null) {
    if (!save.charms.includes(charm) || (id !== null && !save.pets[id])) return
    const previous = id && equippedCharm(id)
    if (previous) previous.owner = null
    charm.owner = id
  }
  function reforge(charm: CharmState | undefined, rng = Math.random) {
    if (!charm || !save.charms.includes(charm) || save.stones < 1 || charm.skills.length === 2) return false
    save.stones--
    charm.rolls++
    const pair = CHARMS[charm.id]!.pair
    const dual = charm.rolls >= REFORGE.pity || rng() < REFORGE.chance
    if (dual) charm.skills = [...pair]
    return true
  }
  function planBuild(id: string, kind: string) {
    const build = BUILDS[kind],
      companion = save.pets[id]
    if (
      !build ||
      !companion ||
      (build.type === 'physical' && !physicalPet(id)) ||
      (build.type === 'magic' && physicalPet(id))
    )
      return null
    const available = (k: BookId) =>
      save.bag[k] > 0 || Object.values(save.pets).some((pet) => pet.slots.includes(k))
    const worn = equippedCharm(id) || null
    const candidates = [worn, ...save.charms.filter((c) => c !== worn)]
    let best = null
    for (const charm of candidates) {
      const extras = (charm?.skills || []).filter((k) => acceptsBook(id, k))
      const slots: (BookId | null)[] = build.skills
        .filter((k) => !extras.includes(k) && available(k))
        .slice(0, 2)
      for (const k of companion.slots) if (k && slots.length < 2 && !slots.includes(k)) slots.push(k)
      while (slots.length < 2) slots.push(null)
      const covered = build.skills.filter((k) => slots.includes(k) || extras.includes(k))
      const donors = []
      for (const k of slots.filter((k) => k !== null)) {
        if (companion.slots.includes(k) || save.bag[k]) continue
        const donor = Object.keys(save.pets).find(
          (other) => other !== id && save.pets[other].slots.includes(k)
        )
        if (donor) donors.push({ id: donor, k })
      }
      const charmDonor = charm?.owner && charm.owner !== id ? charm.owner : null
      const priority = covered.reduce((n, k) => n + (8 >> build.skills.indexOf(k)), 0)
      const score =
        covered.length * 100 +
        priority * 4 -
        (donors.length + Number(!!charmDonor)) * 2 -
        Number(charm !== worn)
      if (!best || score > best.score) best = { slots, charm, covered, donors, charmDonor, score }
    }
    return best
  }
  function applyBuild(id: string, kind: string) {
    const plan = planBuild(id, kind)
    if (!plan?.covered.length) return false
    const companion = save.pets[id]
    for (const k of companion.slots) if (k) save.bag[k]++
    for (const donor of plan.donors) {
      const slots = save.pets[donor.id].slots
      slots[slots.indexOf(donor.k)] = null
      save.bag[donor.k]++
    }
    for (const k of plan.slots) if (k) save.bag[k]--
    companion.slots = plan.slots
    if (plan.charm) wearCharm(plan.charm, id)
    return true
  }
  function washRoll(id: string, rng = Math.random) {
    const companion = save.pets[id]
    if (!companion || id === 'deer' || save.dan < 1 || companion.preview) return false
    save.dan--
    save.washes++
    const starter = companion.starter,
      forced = companion.dry + 1 >= (starter ? WASH.firstFoxPity : WASH.normalPity),
      mut = forced || rng() < WASH.mutantChance
    const apt = starter && mut ? 100 : Math.min(100, (mut ? 90 : 78) + Math.floor(rng() * (mut ? 11 : 23))),
      vit = Math.min(100, (mut ? 90 : 78) + Math.floor(rng() * (mut ? 11 : 23)))
    companion.preview = { mut, apt, vit }
    companion.dry = mut ? 0 : companion.dry + 1
    if (starter && mut) companion.starter = false
    return true
  }

  function finishWash(id: string, adopt: boolean) {
    const companion = save.pets[id]
    if (!companion?.preview) return null
    const key = id + (companion.preview.mut ? 'Mut' : '')
    const learned = adopt && !save.forms[key]
    if (adopt) {
      Object.assign(companion, companion.preview)
      save.forms[key] = true
    }
    companion.preview = null
    return { learned }
  }
  function removeBook(id: string, slot: number) {
    const slots = save.pets[id]?.slots,
      old = slots?.[slot]
    if (!old) return null
    save.bag[old]++
    slots[slot] = null
    return old
  }
  function installBook(id: string, slot: number, book: BookId) {
    const slots = save.pets[id]?.slots
    if (
      !slots ||
      !Number.isInteger(slot) ||
      slot < 0 ||
      slot >= slots.length ||
      !save.bag[book] ||
      slots.includes(book) ||
      !acceptsBook(id, book)
    )
      return null
    const old = removeBook(id, slot)
    save.bag[book]--
    slots[slot] = book
    return { old }
  }
  function rename(id: string, name: string) {
    if (!save.pets[id] || !name.trim()) return false
    save.pets[id].name = name.trim().slice(0, 12)
    return true
  }
  function deploy(id: string) {
    if (!save.pets[id]) return false
    save.active = id
    return true
  }
  return {
    petSkills,
    bondTotals,
    equippedCharm,
    wearCharm,
    reforge,
    planBuild,
    applyBuild,
    washRoll,
    finishWash,
    removeBook,
    installBook,
    rename,
    deploy,
  }
}
