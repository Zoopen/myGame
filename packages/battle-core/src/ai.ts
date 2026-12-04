import { availableSkill } from './skill-action.ts';
import { getLegalTargets } from './targeting.ts';
import type { AiPriority, AiTarget, BattleSkill, Command, RoundRules, Unit } from './types.ts';

function selectSkill(choice: AiPriority['skill'], actor: Unit, rules: RoundRules) {
  if (typeof choice === 'string') return availableSkill(choice, actor, rules);

  let strongest: BattleSkill | undefined;
  for (const id of actor.skills) {
    if (id === 'basic_attack') continue;
    const skill = availableSkill(id, actor, rules);
    if (!skill) continue;
    if (choice.select === 'firstHeal') {
      if (skill.kind === 'heal') return skill;
    } else if (
      skill.kind === 'attack' &&
      (!strongest || skill.powerPermille > strongest.powerPermille)
    ) {
      strongest = skill;
    }
  }
  return strongest;
}

function pickTarget(legal: Unit[], strategy: AiTarget, rng: { next(): number }) {
  if (strategy === 'random') return legal[Math.floor(rng.next() * legal.length)];
  if (strategy === 'lowestHpPct') {
    legal.sort((a, b) => a.hp * b.stats.maxHp - b.hp * a.stats.maxHp || a.slot - b.slot);
  }
  // getLegalTargets 已按槽位升序排列，frontFirst 可以直接取第一位。
  return legal[0];
}

export function chooseAiCommand(
  units: readonly Unit[],
  actor: Unit,
  profileId: string,
  rules: RoundRules,
  rng: { next(): number },
): Command {
  const profile = rules.aiProfiles?.find((p) => p.id === profileId);
  if (!profile) throw new Error('缺少 AI 档案：' + profileId + '，请为 ' + actor.id + ' 提交指令');

  let cast: BattleSkill | undefined;
  let strategy = profile.fallbackTarget;
  for (const rule of profile.priorities) {
    const threshold = rule.allyHpBelowPermille;
    if (
      threshold !== undefined &&
      !units.some(
        (u) => u.alive && u.side === actor.side && u.hp * 1000 < u.stats.maxHp * threshold,
      )
    )
      continue;
    cast = selectSkill(rule.skill, actor, rules);
    if (!cast && rule.skill !== 'basic_attack') continue;
    strategy = rule.target;
    break;
  }

  const skill = cast ?? rules.basicAttack;
  const selectable = skill.target === 'enemySingle' || skill.target === 'allySingle';
  if (cast && !selectable) return { type: 'skill', actorId: actor.id, skillId: cast.id };
  const legal = getLegalTargets(units, actor, skill);
  const targetId = (selectable ? pickTarget(legal, strategy, rng) : legal[0]).id;
  return cast
    ? { type: 'skill', actorId: actor.id, skillId: cast.id, targetId }
    : { type: 'attack', actorId: actor.id, targetId };
}
