import { resolveSkillHit } from './health.ts';
import { applySkillEffects, statModifier } from './skill-effects.ts';
import { selectTargets } from './targeting.ts';
import type { Command, RoundEvent, RoundRules, Unit } from './types.ts';

type HitCommand = Exclude<Command, { type: 'defend' }>;

export function availableSkill(id: string, actor: Unit, rules: RoundRules) {
  if (!actor.skills.includes(id) || (actor.cooldowns[id] ?? 0) !== 0) return undefined;
  return rules.skills?.find((skill) => skill.id === id && skill.mpCost <= actor.mp);
}

export function resolveSkillAction(
  initialUnits: readonly Unit[],
  units: Unit[],
  actor: Unit,
  cmd: HitCommand,
  rules: RoundRules,
  rng: { next(): number },
  events: RoundEvent[],
) {
  const requested = cmd.type === 'skill' && cmd.skillId !== 'basic_attack';
  const cast = requested ? availableSkill(cmd.skillId, actor, rules) : undefined;
  const skill = cast ?? rules.basicAttack;
  const fallback = requested && !cast;
  let targets: Unit[];
  if (fallback) {
    events.push({ t: 'CommandFallback', actorId: actor.id });
    targets = selectTargets(units, actor, skill, cmd.targetId);
    if (!targets.length) targets = selectTargets(units, actor, skill);
  } else {
    // 提交时不可选的目标不能提前锁定；有效目标死亡后再按行动时的阵容重选。
    const legalAtStart = selectTargets(initialUnits, actor, skill, cmd.targetId);
    targets = legalAtStart.length ? selectTargets(units, actor, skill, cmd.targetId) : [];
  }

  const targetId = targets.length === 1 ? targets[0].id : (cmd.targetId ?? targets[0]?.id);
  if (cast) {
    const actual: Command = { type: 'skill', actorId: actor.id, skillId: cast.id };
    if (targetId !== undefined && skill.target !== 'enemyAll' && skill.target !== 'allyAll')
      actual.targetId = targetId;
    events.push({ t: 'ActionStart', actorId: actor.id, cmd: actual });
  } else if (targetId !== undefined) {
    events.push({
      t: 'ActionStart',
      actorId: actor.id,
      cmd: { type: 'attack', actorId: actor.id, targetId },
    });
  }
  if (!targets.length) {
    events.push({ t: 'ActionFizzled', actorId: actor.id });
    return;
  }
  if (cast) {
    if (cast.mpCost > 0) {
      actor.mp -= cast.mpCost;
      events.push({ t: 'MpChange', unitId: actor.id, delta: -cast.mpCost, mpAfter: actor.mp });
    }
    if (actor.cooldowns[cast.id] !== cast.cooldown) {
      actor.cooldowns = { ...actor.cooldowns, [cast.id]: cast.cooldown };
      events.push({
        t: 'CooldownChange',
        unitId: actor.id,
        skillId: cast.id,
        remaining: cast.cooldown,
      });
    }
  }

  const magic = skill.kind === 'heal' || skill.damageType === 'magic';
  let source = actor;
  for (const target of targets) {
    const hit = resolveSkillHit(
      {
        source,
        target,
        skill,
        formations: rules.formations,
        modifiers: {
          attackStatPermille: statModifier(source, magic ? 'matk' : 'atk'),
          defenseStatPermille: statModifier(target, magic ? 'mdef' : 'def'),
        },
      },
      rng,
    );
    events.push(...hit.events);
    const index = units.indexOf(target);
    units[index] = applySkillEffects(source, hit.target, skill, rules, rng, events);
    if (target.id === source.id) source = units[index];
  }
}
