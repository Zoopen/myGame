// 养成循环原型的纯逻辑：存档、属性、历练奖励、洗练、打造、强化、神兽兑换、礼品宠。
// 只为体验验证服务（见 docs/proto-growth.md），不属于正式规格。战斗结果仍全部来自 battle-core。
import { createBattle, createRng, resolveRound } from '@wanlinglu/battle-core';
import type { BattleState, RoundEvent, Stats } from '@wanlinglu/battle-core';
import type { Tables } from '@wanlinglu/data';
import rawConfig from './config.json' with { type: 'json' };
import type { DyeSpec, PartColor } from './dye.ts';

export type ProtoConfig = typeof rawConfig;
export const protoConfig: ProtoConfig = rawConfig;

export type StatKey = keyof Stats;
export type ItemKey = 'lingshi' | 'essence' | 'marrow' | 'blank';
export const itemNames: Record<ItemKey, string> = {
  lingshi: '灵石',
  essence: '神兽之灵',
  marrow: '洗髓露',
  blank: '器胚',
};

export interface Look {
  hue: number;
  sat: number;
  bright: number;
}

export interface Pet {
  id: number;
  species: string;
  beast?: string;
  name: string;
  level: number;
  exp: number;
  quality: string;
  apt: Partial<Record<StatKey, number>>;
  mutant: boolean;
  washFails: number;
  look: Look;
  /** 分部位染色（仅限配置了 partDye 的物种），键为部位 id。设置后取代整体滤色。 */
  parts?: Record<string, PartColor>;
  weapon?: number;
  row: 'front' | 'back';
}

export interface Affix {
  stat: StatKey;
  value: number;
  max: number;
}

export interface Weapon {
  id: number;
  name: string;
  tier: string;
  affixes: Affix[];
  plus: number;
  /** 强化失败累积的保底点。 */
  points: number;
  perfect: boolean;
}

export interface Save {
  v: 1;
  rng: number;
  nextId: number;
  pets: Pet[];
  weapons: Weapon[];
  team: number[];
  items: Record<ItemKey, number>;
  wins: number;
  giftProgress: number;
  beasts: string[];
  /** 画风对照：九尾狐改用矢量版。 */
  vectorFox?: boolean;
}

type Rng = { next(): number };

// 从存档的随机状态继续抽取，抽完写回存档。
function withRng<T>(save: Save, run: (rng: Rng) => T): T {
  const rng = createRng(save.rng);
  const result = run(rng);
  save.rng = rng.state;
  return result;
}

const roll = (rng: Rng, [min, max]: readonly number[]) =>
  min + Math.floor(rng.next() * (max - min + 1));
const chance = (rng: Rng, permille: number) => Math.floor(rng.next() * 1000) < permille;

function pickWeighted<T extends { weight: number }>(rng: Rng, rows: readonly T[]): T {
  const total = rows.reduce((sum, row) => sum + row.weight, 0);
  let ticket = Math.floor(rng.next() * total);
  for (const row of rows) {
    if (ticket < row.weight) return row;
    ticket -= row.weight;
  }
  return rows[rows.length - 1];
}

function rollApt(rng: Rng, range: readonly number[], cfg: ProtoConfig) {
  const apt: Partial<Record<StatKey, number>> = {};
  for (const stat of cfg.aptitude.stats as StatKey[]) apt[stat] = roll(rng, range);
  return apt;
}

/** 资质总评：各项资质的平均千分数。 */
export function aptScore(pet: Pick<Pet, 'apt'>, cfg: ProtoConfig = protoConfig) {
  const stats = cfg.aptitude.stats as StatKey[];
  return Math.floor(stats.reduce((sum, stat) => sum + (pet.apt[stat] ?? 1000), 0) / stats.length);
}

function speciesName(tables: Tables, id: string) {
  return tables.species.find((row) => row.id === id)?.name ?? id;
}

function makePet(
  save: Save,
  rng: Rng,
  tables: Tables,
  cfg: ProtoConfig,
  species: string,
  quality: string,
  row: Pet['row'],
  beast?: ProtoConfig['beasts'][number],
): Pet {
  return {
    id: save.nextId++,
    species,
    beast: beast?.id,
    name: beast?.name ?? speciesName(tables, species),
    level: 1,
    exp: 0,
    quality,
    apt: rollApt(rng, beast ? cfg.aptitude.beast : cfg.aptitude.normal, cfg),
    mutant: false,
    washFails: 0,
    look: beast ? { ...beast.look } : { hue: 0, sat: 100, bright: 100 },
    row,
  };
}

export function newGame(seed: number, tables: Tables, cfg: ProtoConfig = protoConfig): Save {
  const save: Save = {
    v: 1,
    rng: seed >>> 0,
    nextId: 1,
    pets: [],
    weapons: [],
    team: [],
    items: { lingshi: 60, essence: 0, marrow: 3, blank: 1 },
    wins: 0,
    giftProgress: 0,
    beasts: [],
  };
  withRng(save, (rng) => {
    for (const s of cfg.starter) {
      const pet = makePet(save, rng, tables, cfg, s.species, s.quality, s.row as Pet['row']);
      save.pets.push(pet);
      save.team.push(pet.id);
    }
  });
  return save;
}

/** 数据规格 §2 的成长公式（与 battle-core 建战时一致），用于界面展示。 */
export function baseStats(tables: Tables, species: string, level: number, quality: string): Stats {
  const row = tables.species.find((s) => s.id === species);
  if (!row) throw new Error('未知物种：' + species);
  const q = tables.quality.find((r) => r.id === quality)?.permille ?? 1000;
  const stats = { ...row.base };
  for (const key of Object.keys(stats) as StatKey[]) {
    stats[key] = Math.floor(((row.base[key] * 10 + row.growthX10[key] * (level - 1)) * q) / 10000);
  }
  return stats;
}

export function weaponBonus(weapon: Weapon | undefined, cfg: ProtoConfig = protoConfig) {
  const bonus: Partial<Stats> = {};
  if (!weapon) return bonus;
  const scale = 1000 + weapon.plus * cfg.enhance.bonusPermillePerLevel;
  for (const affix of weapon.affixes) {
    bonus[affix.stat] = (bonus[affix.stat] ?? 0) + Math.floor((affix.value * scale) / 1000);
  }
  return bonus;
}

/** 原型的最终属性：成长公式 × 资质 + 灵器。 */
export function applyGrowth(
  stats: Stats,
  pet: Pet,
  weapon?: Weapon,
  cfg: ProtoConfig = protoConfig,
): Stats {
  const out = { ...stats };
  for (const key of Object.keys(out) as StatKey[]) {
    const apt = pet.apt[key] ?? 1000;
    out[key] = Math.floor((out[key] * apt) / 1000);
  }
  const bonus = weaponBonus(weapon, cfg);
  for (const key of Object.keys(bonus) as StatKey[]) out[key] += bonus[key] ?? 0;
  return out;
}

export function petStats(save: Save, pet: Pet, tables: Tables, cfg: ProtoConfig = protoConfig) {
  const weapon = save.weapons.find((w) => w.id === pet.weapon);
  return applyGrowth(baseStats(tables, pet.species, pet.level, pet.quality), pet, weapon, cfg);
}

export function power(stats: Stats) {
  return Math.floor(
    stats.maxHp / 4 +
      stats.atk +
      stats.matk +
      stats.def +
      stats.mdef +
      stats.spd / 2 +
      stats.crit * 2,
  );
}

export function teamPets(save: Save) {
  return save.team.map((id) => save.pets.find((p) => p.id === id)).filter((p): p is Pet => !!p);
}

/** 按出战顺序分配站位：前排 0–2，后排 3–4；一排满了自动挪到另一排。 */
export function teamSlots(pets: readonly Pet[]) {
  const front = [0, 1, 2];
  const back = [3, 4];
  return pets.map((pet) => {
    const preferred = pet.row === 'front' ? front : back;
    const other = pet.row === 'front' ? back : front;
    return (preferred.shift() ?? other.shift()) as 0 | 1 | 2 | 3 | 4;
  });
}

export function startBattle(
  save: Save,
  zoneId: string,
  tables: Tables,
  cfg: ProtoConfig = protoConfig,
) {
  const zone = cfg.zones.find((z) => z.id === zoneId);
  if (!zone) throw new Error('未知历练地：' + zoneId);
  const pets = teamPets(save);
  if (!pets.length) throw new Error('请先安排出战灵兽');
  const slots = teamSlots(pets);
  const seed = withRng(save, (rng) => Math.floor(rng.next() * 0x100000000) >>> 0);
  const state = createBattle(
    {
      tables,
      player: pets.map((pet, i) => ({
        species: pet.species,
        level: pet.level,
        slot: slots[i],
        quality: pet.quality,
      })),
      enemy: zone.enemies.map((e) => ({ ...e })),
    },
    seed,
  );
  // 原型：资质与灵器在开战前叠到属性上（正式规格需给 UnitSetup 增加加成输入，见 OPEN_QUESTIONS）。
  pets.forEach((pet, i) => {
    const unit = state.units.find((u) => u.side === 'player' && u.slot === slots[i])!;
    const weapon = save.weapons.find((w) => w.id === pet.weapon);
    unit.stats = applyGrowth(unit.stats, pet, weapon, cfg);
    unit.hp = unit.stats.maxHp;
    unit.mp = unit.stats.maxMp;
  });
  return { state, petIds: pets.map((p) => p.id), slots };
}

export interface ResolvedRound {
  state: BattleState;
  events: readonly RoundEvent[];
}

export function autoResolve(initial: BattleState) {
  const rounds: ResolvedRound[] = [];
  let state = initial;
  while (!state.result) {
    const round = resolveRound(state, [], { autoBattle: true });
    rounds.push(round);
    state = round.state;
  }
  return { final: state, rounds };
}

export interface BattleReport {
  result: BattleState['result'];
  rounds: number;
  damage: Record<string, number>;
  kills: Record<string, number>;
  taken: number;
  flawless: boolean;
}

export function battleReport(rounds: readonly ResolvedRound[], final: BattleState): BattleReport {
  const damage: Record<string, number> = {};
  const kills: Record<string, number> = {};
  let taken = 0;
  let lastHitter: Record<string, string> = {};
  for (const { events } of rounds) {
    for (const event of events) {
      if (event.t === 'Damage') {
        if (event.sourceId.startsWith('player')) {
          damage[event.sourceId] = (damage[event.sourceId] ?? 0) + event.amount;
          lastHitter = { ...lastHitter, [event.targetId]: event.sourceId };
        } else if (event.targetId.startsWith('player')) taken += event.amount;
      } else if (event.t === 'Death' && event.unitId.startsWith('enemy')) {
        const killer = lastHitter[event.unitId];
        if (killer) kills[killer] = (kills[killer] ?? 0) + 1;
      }
    }
  }
  const lost = final.units.some((u) => u.side === 'player' && !u.alive);
  return {
    result: final.result,
    rounds: final.round,
    damage,
    kills,
    taken,
    flawless: !lost && taken === 0,
  };
}

export interface LevelUp {
  petId: number;
  name: string;
  from: number;
  to: number;
}

export interface Rewards {
  win: boolean;
  exp: number;
  items: Partial<Record<ItemKey, number>>;
  levelUps: LevelUp[];
  gift?: Pet;
}

export function addExp(pet: Pet, amount: number, tables: Tables) {
  const cap = tables.levels.length;
  pet.exp += amount;
  for (;;) {
    const need = tables.levels.find((row) => row.level === pet.level)?.expToNext;
    if (pet.level >= cap || need === undefined || pet.exp < need) break;
    pet.exp -= need;
    pet.level++;
  }
  if (pet.level >= cap) pet.exp = 0;
}

export function expToNext(pet: Pet, tables: Tables) {
  return pet.level >= tables.levels.length
    ? 0
    : (tables.levels.find((row) => row.level === pet.level)?.expToNext ?? 0);
}

/** 结算一场历练：胜利得经验与掉落，满场次送礼品宠；失败无奖励。 */
export function settle(
  save: Save,
  zoneId: string,
  petIds: readonly number[],
  win: boolean,
  tables: Tables,
  cfg: ProtoConfig = protoConfig,
): Rewards {
  const zone = cfg.zones.find((z) => z.id === zoneId)!;
  const rewards: Rewards = { win, exp: 0, items: {}, levelUps: [] };
  if (!win) return rewards;
  save.wins++;
  rewards.exp = zone.exp;
  for (const id of petIds) {
    const pet = save.pets.find((p) => p.id === id);
    if (!pet) continue;
    const from = pet.level;
    addExp(pet, zone.exp, tables);
    if (pet.level > from)
      rewards.levelUps.push({ petId: pet.id, name: pet.name, from, to: pet.level });
  }
  withRng(save, (rng) => {
    const gain = (item: ItemKey, n: number) => {
      save.items[item] += n;
      rewards.items[item] = (rewards.items[item] ?? 0) + n;
    };
    gain('lingshi', roll(rng, zone.lingshi));
    for (const drop of zone.drops) {
      if (chance(rng, drop.chancePermille)) gain(drop.item as ItemKey, roll(rng, drop.amount));
    }
    save.giftProgress++;
    if (save.giftProgress >= cfg.gift.everyWins) {
      save.giftProgress = 0;
      const species = cfg.gift.pool[Math.floor(rng.next() * cfg.gift.pool.length)];
      const quality = pickWeighted(rng, cfg.gift.qualityWeights).quality;
      const pet = makePet(save, rng, tables, cfg, species, quality, 'front');
      save.pets.push(pet);
      rewards.gift = pet;
    }
  });
  return rewards;
}

export interface WashResult {
  apt: Pet['apt'];
  mutant: boolean;
  byPity: boolean;
}

/** 洗练资质：消耗洗髓露得到一组候选资质，由玩家决定是否替换。变异概率与保底读自 pity.json。 */
export function wash(
  save: Save,
  petId: number,
  tables: Tables,
  cfg: ProtoConfig = protoConfig,
): WashResult {
  const pet = save.pets.find((p) => p.id === petId);
  if (!pet) throw new Error('找不到灵兽');
  if (save.items.marrow < cfg.aptitude.washCost.marrow) throw new Error('洗髓露不足');
  save.items.marrow -= cfg.aptitude.washCost.marrow;
  const { mutantChancePermille, pityCount } = tables.pity.wash;
  return withRng(save, (rng) => {
    const lucky = chance(rng, mutantChancePermille);
    const byPity = !lucky && pet.washFails + 1 >= pityCount;
    const mutant = lucky || byPity;
    pet.washFails = mutant ? 0 : pet.washFails + 1;
    const range = mutant
      ? cfg.aptitude.mutant
      : pet.beast
        ? cfg.aptitude.beast
        : cfg.aptitude.normal;
    return { apt: rollApt(rng, range, cfg), mutant, byPity };
  });
}

export function acceptWash(save: Save, petId: number, result: WashResult) {
  const pet = save.pets.find((p) => p.id === petId);
  if (!pet) throw new Error('找不到灵兽');
  const becameMutant = result.mutant && !pet.mutant;
  pet.apt = { ...result.apt };
  pet.mutant = result.mutant;
  // 新变异的灵兽换上专属异色；之后玩家仍可自行染色。
  const mutantLook = partDyeSpec(pet.species)?.mutant;
  if (becameMutant && mutantLook) pet.parts = structuredClone(mutantLook.colors);
}

export type SpeciesDye = DyeSpec & { mutant?: { name: string; colors: Record<string, PartColor> } };

export function partDyeSpec(
  species: string,
  cfg: ProtoConfig = protoConfig,
): SpeciesDye | undefined {
  return (cfg.partDye.species as unknown as Record<string, SpeciesDye | undefined>)[species];
}

export function forge(save: Save, cfg: ProtoConfig = protoConfig): Weapon {
  const { cost } = cfg.forge;
  if (save.items.blank < cost.blank || save.items.lingshi < cost.lingshi)
    throw new Error('材料不足');
  save.items.blank -= cost.blank;
  save.items.lingshi -= cost.lingshi;
  return withRng(save, (rng) => {
    const tier = pickWeighted(rng, cfg.forge.tiers);
    const pool = [...cfg.forge.affixes];
    const affixes: Affix[] = [];
    for (let i = 0; i < tier.affixes && pool.length; i++) {
      const [pick] = pool.splice(Math.floor(rng.next() * pool.length), 1);
      const ratio = roll(rng, [cfg.forge.minRollPermille, 1000]);
      affixes.push({
        stat: pick.stat as StatKey,
        value: Math.max(1, Math.floor((pick.max * ratio) / 1000)),
        max: pick.max,
      });
    }
    const { prefix, suffix } = cfg.forge.names;
    const name =
      prefix[Math.floor(rng.next() * prefix.length)] +
      suffix[Math.floor(rng.next() * suffix.length)];
    const perfect =
      tier.affixes >= 3 &&
      affixes.every((a) => a.value * 1000 >= a.max * cfg.forge.perfectRollPermille);
    const weapon: Weapon = {
      id: save.nextId++,
      name,
      tier: tier.id,
      affixes,
      plus: 0,
      points: 0,
      perfect,
    };
    save.weapons.push(weapon);
    return weapon;
  });
}

export function enhanceCost(weapon: Weapon, cfg: ProtoConfig = protoConfig) {
  return (weapon.plus + 1) * cfg.enhance.lingshiPerLevel;
}

export interface EnhanceResult {
  success: boolean;
  byPity: boolean;
  plus: number;
}

/** 强化：失败累积保底点，攒满 pity.json 的 enhance.pityPoints 必成。失败不掉级。 */
export function enhance(
  save: Save,
  weaponId: number,
  tables: Tables,
  cfg: ProtoConfig = protoConfig,
): EnhanceResult & { points: number } {
  const weapon = save.weapons.find((w) => w.id === weaponId);
  if (!weapon) throw new Error('找不到灵器');
  if (weapon.plus >= cfg.enhance.maxLevel) throw new Error('已强化到顶');
  const cost = enhanceCost(weapon, cfg);
  if (save.items.lingshi < cost) throw new Error('灵石不足');
  save.items.lingshi -= cost;
  const { points } = weapon;
  return withRng(save, (rng) => {
    const success = chance(rng, cfg.enhance.chancePermille[weapon.plus]);
    const byPity = !success && points + 1 >= tables.pity.enhance.pityPoints;
    if (success || byPity) {
      weapon.plus++;
      weapon.points = 0;
      return { success: true, byPity, plus: weapon.plus, points: 0 };
    }
    weapon.points = points + 1;
    return { success: false, byPity: false, plus: weapon.plus, points: weapon.points };
  });
}

export function redeemBeast(
  save: Save,
  beastId: string,
  tables: Tables,
  cfg: ProtoConfig = protoConfig,
): Pet {
  const beast = cfg.beasts.find((b) => b.id === beastId);
  if (!beast) throw new Error('未知神兽');
  if (save.beasts.includes(beastId)) throw new Error('已拥有');
  if (save.items.essence < beast.cost) throw new Error('神兽之灵不足');
  save.items.essence -= beast.cost;
  save.beasts.push(beastId);
  return withRng(save, (rng) => {
    const pet = makePet(save, rng, tables, cfg, beast.species, 'shen', 'front', beast);
    save.pets.push(pet);
    return pet;
  });
}

export function equip(save: Save, petId: number, weaponId: number | undefined) {
  for (const pet of save.pets)
    if (weaponId !== undefined && pet.weapon === weaponId) pet.weapon = undefined;
  const pet = save.pets.find((p) => p.id === petId);
  if (pet) pet.weapon = weaponId;
}

export function toggleTeam(save: Save, petId: number, cfg: ProtoConfig = protoConfig) {
  if (save.team.includes(petId)) {
    if (save.team.length > 1) save.team = save.team.filter((id) => id !== petId);
    return;
  }
  if (save.team.length < cfg.teamSize) save.team.push(petId);
}

export function zoneUnlocked(save: Save, zoneIndex: number, cfg: ProtoConfig = protoConfig) {
  if (zoneIndex === 0) return true;
  const best = Math.max(...save.pets.map((p) => p.level));
  return best >= cfg.zones[zoneIndex].recommend - 2;
}
