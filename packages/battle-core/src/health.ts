import type { Element, Side, Unit } from './types.ts';

type ElementMatchup = 'strong' | 'weak' | 'even';
type Ranks = { front: number; back: number };

export interface SkillHit {
  source: Unit;
  target: Unit;
  skill: {
    kind: 'attack' | 'heal' | 'support';
    element: Element;
    damageType?: 'physical' | 'magic';
    powerPermille: number;
  };
  formations: Record<Side, { dealtPermille: Ranks; takenPermille: Ranks }>;
  // 传入本次攻防属性对应的修正合计，暴击加成单独使用百分点。
  modifiers?: {
    attackStatPermille?: number;
    defenseStatPermille?: number;
    critPoints?: number;
    damageBonusPermille?: number;
    reductionPermille?: number;
  };
}

export type HealthEvent =
  | {
      t: 'Damage';
      sourceId: string;
      targetId: string;
      amount: number;
      absorbed: number;
      crit: boolean;
      elem: ElementMatchup;
      hpAfter: number;
    }
  | { t: 'Heal'; sourceId: string; targetId: string; amount: number; hpAfter: number }
  | { t: 'StatusExpired'; targetId: string; status: string }
  | { t: 'Death'; unitId: string };

export interface HealthResult {
  target: Unit;
  events: HealthEvent[];
}

const strongAgainst: Record<Element, Element | null> = {
  metal: 'wood',
  wood: 'earth',
  earth: 'water',
  water: 'fire',
  fire: 'metal',
  none: null,
};
const elementPermille = { strong: 1250, weak: 800, even: 1000 };

function matchup(element: Element, target: Element): ElementMatchup {
  if (strongAgainst[element] === target) return 'strong';
  if (strongAgainst[target] === element) return 'weak';
  return 'even';
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function scale(value: number, permille: number) {
  return Math.floor((value * permille) / 1000);
}

export function effectiveStat(base: number, modifier = 0) {
  return Math.max(1, scale(base, 1000 + modifier));
}

function takeDamage(
  target: Unit,
  sourceId: string,
  incoming: number,
  crit: boolean,
  elem: ElementMatchup,
): HealthResult {
  const shield = target.statuses.find((status) => status.id === 'shield');
  const absorbed = Math.min(incoming, shield?.value ?? 0);
  const hpAfter = Math.max(0, target.hp - (incoming - absorbed));
  const events: HealthEvent[] = [
    {
      t: 'Damage',
      sourceId,
      targetId: target.id,
      amount: target.hp - hpAfter,
      absorbed,
      crit,
      elem,
      hpAfter,
    },
  ];
  let statuses = target.statuses;
  if (shield && absorbed > 0) {
    if (absorbed === shield.value) {
      statuses = statuses.filter((status) => status !== shield);
      events.push({ t: 'StatusExpired', targetId: target.id, status: 'shield' });
    } else {
      statuses = statuses.map((status) =>
        status === shield ? { ...shield, value: shield.value - absorbed } : status,
      );
    }
  }
  if (hpAfter === 0) {
    statuses = [];
    events.push({ t: 'Death', unitId: target.id });
  }
  return { target: { ...target, hp: hpAfter, alive: hpAfter > 0, statuses }, events };
}

export function resolveSkillHit(
  { source, target, skill, formations, modifiers = {} }: SkillHit,
  rng: { next(): number },
): HealthResult {
  if (!source.alive || !target.alive || skill.kind === 'support') return { target, events: [] };

  if (skill.kind === 'heal') {
    const matk = effectiveStat(source.stats.matk, modifiers.attackStatPermille);
    const amount = Math.min(target.stats.maxHp - target.hp, scale(matk, skill.powerPermille));
    const hpAfter = target.hp + amount;
    return {
      target: { ...target, hp: hpAfter },
      events: [{ t: 'Heal', sourceId: source.id, targetId: target.id, amount, hpAfter }],
    };
  }
  if (!skill.damageType) throw new Error('攻击技能缺少 damageType');
  const physical = skill.damageType === 'physical';
  const attack = effectiveStat(
    physical ? source.stats.atk : source.stats.matk,
    modifiers.attackStatPermille,
  );
  const defense = effectiveStat(
    physical ? target.stats.def : target.stats.mdef,
    modifiers.defenseStatPermille,
  );
  const elem = matchup(skill.element, target.element);
  const critChance = clamp(source.stats.crit + (modifiers.critPoints ?? 0), 0, 75);
  const crit = rng.next() * 100 < critChance;
  const variance = 950 + Math.floor(rng.next() * 101);
  const damagePermille = clamp(
    1000 + (modifiers.damageBonusPermille ?? 0) - (modifiers.reductionPermille ?? 0),
    200,
    3000,
  );

  // 战斗 §6：每一步各自取整，合并或交换倍率会改变结果。
  let value = scale(attack * 1000, skill.powerPermille);
  value = Math.floor((value * 100) / (100 + defense));
  value = scale(value, elementPermille[elem]);
  value = scale(value, clamp(1000 + 20 * (source.level - target.level), 850, 1150));
  value = scale(value, crit ? 1500 : 1000);
  value = scale(value, variance);
  value = scale(value, formations[source.side].dealtPermille[source.slot < 3 ? 'front' : 'back']);
  value = scale(value, formations[target.side].takenPermille[target.slot < 3 ? 'front' : 'back']);
  value = scale(value, damagePermille);
  value = scale(value, target.defending ? 500 : 1000);
  return takeDamage(target, source.id, Math.max(1, Math.floor(value / 1000)), crit, elem);
}

export function resolveBurn(target: Unit, ratioPermille: number): HealthResult {
  const burn = target.statuses.find((status) => status.id === 'burn');
  if (!target.alive || !burn) return { target, events: [] };
  if (burn.snapshotAtk === undefined) throw new Error('灼烧状态缺少 snapshotAtk');
  return takeDamage(
    target,
    burn.sourceId,
    scale(burn.snapshotAtk, ratioPermille) * burn.stacks,
    false,
    'even',
  );
}
