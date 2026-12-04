import {
  availableSkill,
  getLegalTargets,
  resolveSkillHit,
  statModifier,
} from '@wanlinglu/battle-core';
import type { BattleSkill, BattleState, Command, RoundRules, Unit } from '@wanlinglu/battle-core';

// M1 任务清单 M1.5 节：聪明玩家策略。只读回合开始时的公开战场，不消耗战斗随机数。

type AttackSkill = RoundRules['basicAttack'] | BattleSkill;

// 生命比例 a < b，交叉相乘避免浮点。
const lowerRatio = (a: Unit, b: Unit) => a.hp * b.stats.maxHp - b.hp * a.stats.maxHp;

function usableAttacks(actor: Unit, rules: RoundRules): { id: string; skill: AttackSkill }[] {
  const list: { id: string; skill: AttackSkill }[] = [
    { id: 'basic_attack', skill: rules.basicAttack },
  ];
  for (const id of actor.skills) {
    if (id === 'basic_attack') continue;
    const skill = availableSkill(id, actor, rules);
    if (skill?.kind === 'attack') list.push({ id, skill });
  }
  return list;
}

// 不暴击、浮动取上限 1050 的伤害估计；计入目标护盾，不计防御指令。
const worstRoll = { next: () => 0.999999 };

function estimateHit(state: BattleState, source: Unit, target: Unit, skill: AttackSkill) {
  const magic = skill.damageType === 'magic';
  const hit = resolveSkillHit(
    {
      source,
      target: { ...target, defending: false },
      skill,
      formations: state.rules.formations,
      modifiers: {
        attackStatPermille: statModifier(source, magic ? 'matk' : 'atk'),
        defenseStatPermille: statModifier(target, magic ? 'mdef' : 'def'),
      },
    },
    worstRoll,
  );
  return hit.events.reduce((sum, e) => sum + (e.t === 'Damage' ? e.amount : 0), 0);
}

export function threatTo(state: BattleState, target: Unit): number {
  let total = 0;
  for (const enemy of state.units) {
    if (!enemy.alive || enemy.side === target.side) continue;
    let worst = 0;
    for (const { skill } of usableAttacks(enemy, state.rules)) {
      if (!getLegalTargets(state.units, enemy, skill).some((u) => u.id === target.id)) continue;
      worst = Math.max(worst, estimateHit(state, enemy, target, skill));
    }
    total += worst;
  }
  return total;
}

function decide(state: BattleState, actor: Unit, allies: Unit[]): Command {
  const { rules } = state;
  // 1. 治疗：有友方生命比例低于 500‰。
  const heal = actor.skills
    .map((id) => availableSkill(id, actor, rules))
    .find((skill) => skill?.kind === 'heal');
  if (heal && allies.some((u) => u.hp * 1000 < u.stats.maxHp * 500)) {
    if (heal.target !== 'allySingle') return { type: 'skill', actorId: actor.id, skillId: heal.id };
    const target = [...allies].sort((a, b) => lowerRatio(a, b) || a.slot - b.slot)[0];
    return { type: 'skill', actorId: actor.id, skillId: heal.id, targetId: target.id };
  }
  // 2. 防御：至少两名存活友方，且本回合威胁不小于当前生命。
  if (allies.length >= 2 && threatTo(state, actor) >= actor.hp)
    return { type: 'defend', actorId: actor.id };
  // 3. 攻击：威力最高的可用攻击，同威力取技能栏靠前者；目标取生命点数最低者。
  const { id, skill } = usableAttacks(actor, rules).reduce((best, next) =>
    next.skill.powerPermille > best.skill.powerPermille ? next : best,
  );
  const legal = getLegalTargets(state.units, actor, skill);
  if (skill.target !== 'enemySingle' && skill.target !== 'allySingle')
    return { type: 'skill', actorId: actor.id, skillId: id };
  const target = [...legal].sort((a, b) => a.hp - b.hp || a.slot - b.slot)[0];
  return id === 'basic_attack'
    ? { type: 'attack', actorId: actor.id, targetId: target.id }
    : { type: 'skill', actorId: actor.id, skillId: id, targetId: target.id };
}

export function smartCommands(state: BattleState): Command[] {
  const allies = state.units
    .filter((u) => u.side === 'player' && u.alive)
    .sort((a, b) => a.slot - b.slot);
  return allies.filter((u) => u.ai === 'manual').map((actor) => decide(state, actor, allies));
}
