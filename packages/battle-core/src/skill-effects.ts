import { effectiveStat } from './health.ts';
import type { RoundEvent, RoundRules, Stats, StatusInstance, Unit } from './types.ts';

function statusPrefix(stat: keyof Stats) {
  return stat.replace(/[A-Z]/g, (letter) => '_' + letter.toLowerCase());
}

export function statusApplied(targetId: string, { id, ...details }: StatusInstance): RoundEvent {
  return { t: 'StatusApplied', targetId, status: id, ...details };
}

export function statModifier(unit: Unit, stat: keyof Stats): number {
  const prefix = statusPrefix(stat);
  const up = prefix + '_up';
  const down = prefix + '_down';
  return unit.statuses.reduce(
    (sum, status) => sum + (status.id === up || status.id === down ? status.value : 0),
    0,
  );
}

export function applySkillEffects(
  source: Unit,
  target: Unit,
  skill: RoundRules['basicAttack'],
  rules: Pick<RoundRules, 'statuses'>,
  rng: { next(): number },
  events: RoundEvent[],
): Unit {
  if (!skill.effects.length) return target;
  let statuses = target.statuses;
  for (const effect of skill.effects) {
    // 命中前消耗该目标的效果抽数，包括主伤害致死、免疫和必中的情况。
    if (effect.type === 'status' && rng.next() * 1000 >= effect.chancePermille) continue;
    if (!target.alive) continue;
    let id: string;
    switch (effect.type) {
      case 'shield':
        id = 'shield';
        break;
      case 'status':
        id = effect.status;
        break;
      case 'statMod':
        id = statusPrefix(effect.stat) + (effect.modPermille < 0 ? '_down' : '_up');
        break;
    }
    const definition = rules.statuses.find((row) => row.id === id);
    if (!definition) throw new Error('未知技能状态：' + id);
    const isControl = id === 'stun' || definition.kind === 'control';
    if (isControl && statuses.some((status) => status.id === 'tenacity')) {
      events.push({ t: 'StatusResisted', targetId: target.id, status: id });
      continue;
    }
    const previous = statuses.find((status) => status.id === id);
    if (id === 'stun' && previous) continue;
    const next: StatusInstance = {
      id,
      stacks: 1,
      remaining: effect.duration,
      value: 0,
      sourceId: source.id,
    };
    if (effect.type === 'shield') {
      const added = Math.floor((target.stats.maxHp * effect.pctPermille) / 1000);
      next.value = Math.min(target.stats.maxHp, (previous?.value ?? 0) + added);
      next.remaining = Math.max(previous?.remaining ?? 0, effect.duration);
    } else if (effect.type === 'statMod') {
      // 增益与减益使用不同 id，同 id 的数值同号，取绝对值较大者即效果更强者。
      const kept = previous?.value ?? 0;
      next.value = Math.abs(kept) > Math.abs(effect.modPermille) ? kept : effect.modPermille;
    } else {
      const addedStacks = id === 'burn' ? 1 : (effect.stacks ?? 1);
      next.stacks = Math.min(definition.maxStacks ?? 1, (previous?.stacks ?? 0) + addedStacks);
      if (id === 'burn') {
        const stat = skill.damageType === 'magic' ? 'matk' : 'atk';
        // 自身也是目标时，此前按顺序生效的属性修正已经计入本次快照。
        const caster = source.id === target.id ? { ...source, statuses } : source;
        next.snapshotAtk = effectiveStat(caster.stats[stat], statModifier(caster, stat));
      }
    }
    statuses = previous
      ? statuses.map((status) => (status === previous ? next : status))
      : [...statuses, next];
    events.push(statusApplied(target.id, next));
  }
  return statuses === target.statuses ? target : { ...target, statuses };
}
