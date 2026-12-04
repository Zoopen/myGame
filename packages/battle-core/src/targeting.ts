import type { Targeting, Unit } from './types.ts';

export function byPosition(a: Unit, b: Unit) {
  return a.side === b.side ? a.slot - b.slot : a.side === 'player' ? -1 : 1;
}

export function getLegalTargets(units: readonly Unit[], actor: Unit, skill: Targeting): Unit[] {
  if (!actor.alive) return [];
  if (skill.target === 'self') return [actor];
  const hostile = skill.target === 'enemySingle' || skill.target === 'enemyAll';
  const candidates = units
    .filter((unit) => unit.alive && (hostile ? unit.side !== actor.side : unit.side === actor.side))
    .sort((a, b) => a.slot - b.slot);
  if (skill.target === 'allyLowestHp') {
    // 交叉相乘比较生命比例，避免除法；同比例取槽位小者。
    return candidates
      .sort((a, b) => a.hp * b.stats.maxHp - b.hp * a.stats.maxHp || a.slot - b.slot)
      .slice(0, 1);
  }
  if (skill.target === 'enemySingle' && skill.range === 'melee') {
    const front = candidates.filter((unit) => unit.slot < 3);
    if (front.length > 0) return front;
  }
  return candidates;
}

export function selectTargets(
  units: readonly Unit[],
  actor: Unit,
  skill: Targeting,
  targetId?: string,
): Unit[] {
  const legal = getLegalTargets(units, actor, skill);
  if (skill.target !== 'enemySingle' && skill.target !== 'allySingle') return legal;
  const requested = units.find((unit) => unit.id === targetId);
  if (
    targetId === undefined ||
    (requested && !requested.alive && requested.side === legal[0]?.side)
  ) {
    return legal.slice(0, 1);
  }
  return legal.filter((unit) => unit.id === targetId);
}
