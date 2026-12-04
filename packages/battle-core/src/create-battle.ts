import { createRng } from './rng.ts';
import { statKeys } from './types.ts';
import type {
  BattleSetup,
  BattleSkill,
  BattleState,
  RoundRules,
  Side,
  Slot,
  Unit,
} from './types.ts';

function isSlot(slot: number): slot is Slot {
  return Number.isInteger(slot) && slot >= 0 && slot <= 4;
}

function createTeam(setup: BattleSetup, side: Side): Unit[] {
  const entries = setup[side];
  if (entries.length < 1 || entries.length > 5) {
    throw new RangeError(side + ' 阵容须有 1 至 5 个单位');
  }
  const { tables } = setup;
  const occupied = new Set<Slot>();
  const units = entries.map((entry): Unit => {
    const { slot, level } = entry;
    if (!isSlot(slot) || occupied.has(slot))
      throw new RangeError(side + ' 槽位无效或重复：' + slot);
    occupied.add(slot);
    if (!tables.levels.some((row) => row.level === level))
      throw new RangeError('无效等级：' + level);
    const species = tables.species.find((row) => row.id === entry.species);
    if (!species) throw new Error('未知物种：' + entry.species);

    let qualityPermille = 1000;
    if (entry.quality !== undefined) {
      const quality = tables.quality.find((row) => row.id === entry.quality);
      if (!quality) throw new Error('未知品质：' + entry.quality);
      qualityPermille = quality.permille;
    }
    const stats = { ...species.base };
    for (const key of statKeys) {
      const baseAndGrowth = species.base[key] * 10 + species.growthX10[key] * (level - 1);
      stats[key] = Math.floor((baseAndGrowth * qualityPermille) / 10000);
    }
    return {
      id: side + '_' + slot,
      species: species.id,
      side,
      slot,
      level,
      element: species.element,
      stats,
      hp: stats.maxHp,
      mp: stats.maxMp,
      skills: [...species.skills],
      statuses: [],
      cooldowns: Object.fromEntries(species.skills.map((id) => [id, 0])),
      ai: side === 'player' && species.ai !== 'auto' ? 'manual' : species.ai,
      defending: false,
      alive: stats.maxHp > 0,
    };
  });
  return units.sort((left, right) => left.slot - right.slot);
}

function roundRules({ tables, formationIds }: BattleSetup): RoundRules {
  const basic = tables.skills.find((row) => row.id === 'basic_attack');
  if (basic?.kind !== 'attack' || !basic.damageType || !basic.range)
    throw new Error('缺少有效的普攻配置 basic_attack');
  function formationFor(side: Side) {
    const id = formationIds?.[side] ?? 'balance';
    const row = tables.formations.find((row) => row.id === id);
    if (!row) throw new Error('未知阵型：' + id);
    return {
      dealtPermille: { ...row.dealtPermille },
      takenPermille: { ...row.takenPermille },
      spdModPermille: row.spdModPermille,
    };
  }
  // 建战时深拷贝规则，之后修改数据表不会影响进行中的战斗。
  const copySkill = (row: BattleSkill): BattleSkill => ({
    ...row,
    effects: row.effects.map((effect) => ({ ...effect })),
  });
  const { kind, powerPermille, element, damageType, range, target } = basic;
  return {
    basicAttack: {
      kind,
      powerPermille,
      element,
      damageType,
      range,
      target,
      effects: basic.effects.map((effect) => ({ ...effect })),
    },
    skills: tables.skills.filter((row) => row.id !== 'basic_attack').map(copySkill),
    aiProfiles: tables.aiProfiles.map(({ id, priorities, fallbackTarget }) => ({
      id,
      fallbackTarget,
      priorities: priorities.map((rule) => ({
        ...rule,
        skill: typeof rule.skill === 'string' ? rule.skill : { ...rule.skill },
      })),
    })),
    formations: { player: formationFor('player'), enemy: formationFor('enemy') },
    statuses: tables.statuses.map((row) => ({ ...row })),
  };
}

export function createBattle(setup: BattleSetup, seed: number): BattleState {
  return {
    rules: roundRules(setup),
    round: 0,
    rngState: createRng(seed).state,
    units: [...createTeam(setup, 'player'), ...createTeam(setup, 'enemy')],
  };
}
