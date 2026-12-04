import { availableSkill, getLegalTargets } from '@wanlinglu/battle-core';
import type { BattleState, Command, Targeting, Unit } from '@wanlinglu/battle-core';
import type { Tables } from '@wanlinglu/data';

interface ActionChoice {
  id: string;
  name: string;
  detail: string;
  targetLabel: string;
  commands: Command[];
}

function targetChoices(units: Unit[], actor: Unit, id: string, skill: Targeting) {
  const legal = getLegalTargets(units, actor, skill);
  const cast = { type: 'skill', actorId: actor.id, skillId: id } as const;
  if (skill.target === 'enemySingle' || skill.target === 'allySingle') {
    const protectedRear =
      skill.target === 'enemySingle' &&
      skill.range === 'melee' &&
      units.some((u) => u.alive && u.side !== actor.side && !legal.includes(u));
    return {
      targetLabel: protectedRear ? '目标 · 前排保护' : '目标',
      commands: legal.map((u): Command =>
        id === 'basic_attack'
          ? { type: 'attack', actorId: actor.id, targetId: u.id }
          : { ...cast, targetId: u.id },
      ),
    };
  }
  // 固定目标在行动时由核心选定，尤其是生命最低的友方可能在本回合内改变。
  const labels = {
    self: '自身',
    enemyAll: '敌方全体',
    allyAll: '我方全体',
    allyLowestHp: '行动时生命最低的友方',
  };
  return { targetLabel: labels[skill.target], commands: legal.length ? [cast] : [] };
}

export function getRoundChoices(state: BattleState, tables: Tables) {
  if (state.result) return [];
  const rules = state.rules;
  if (!rules) throw new Error('战斗缺少技能配置');
  const actors = state.units
    .filter((u) => u.side === 'player' && u.alive && u.ai === 'manual')
    .sort((a, b) => a.slot - b.slot);
  return actors.map((actor) => {
    const actions: ActionChoice[] = [];
    for (const id of actor.skills) {
      const name = tables.skills.find((row) => row.id === id)?.name ?? id;
      if (id === 'basic_attack') {
        actions.push({
          id,
          name,
          detail: '',
          ...targetChoices(state.units, actor, id, rules.basicAttack),
        });
        continue;
      }
      const skill = rules.skills?.find((s) => s.id === id);
      if (!skill) continue;
      const usable = availableSkill(id, actor, rules);
      const targets = targetChoices(state.units, actor, id, skill);
      let detail = `${skill.mpCost} 灵力`;
      if (!usable) {
        const remaining = actor.cooldowns[id];
        detail = remaining ? `冷却 ${remaining} 回合` : `灵力不足（需 ${skill.mpCost}）`;
      }
      actions.push({
        id,
        name,
        detail,
        targetLabel: targets.targetLabel,
        commands: usable ? targets.commands : [],
      });
    }
    actions.push({
      id: 'defend',
      name: '防御',
      detail: '',
      targetLabel: '自身',
      commands: [{ type: 'defend', actorId: actor.id }],
    });
    return { actor, actions };
  });
}
