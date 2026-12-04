import type { BattleState, RoundEvent } from '@wanlinglu/battle-core';
import type { Tables } from '@wanlinglu/data';

const statusNames = new Map([
  ['stun', '眩晕'],
  ['tenacity', '韧性'],
  ['shield', '护盾'],
  ['burn', '灼烧'],
  ['spd_up', '速度提升'],
]);

export function statusName(id: string): string {
  return statusNames.get(id) ?? id;
}

export function describeEvent(
  event: RoundEvent,
  state: BattleState,
  tables: Tables,
): string | undefined {
  const speciesName = (id: string) => tables.species.find((row) => row.id === id)?.name ?? id;
  function unitName(id: string): string {
    const unit = state.units.find((u) => u.id === id);
    if (!unit) return id;
    const name = speciesName(unit.species);
    if (!state.units.some((u) => u.id !== id && speciesName(u.species) === name)) return name;
    return `${name}（${unit.side === 'player' ? '我方' : '敌方'}${unit.slot + 1}号位）`;
  }

  switch (event.t) {
    case 'RoundStart':
      return `第 ${event.round} 回合开始`;
    case 'ActionStart': {
      const actor = unitName(event.actorId);
      const cmd = event.cmd;
      if (cmd.type === 'defend') return `${actor}采取防御`;
      if (cmd.type === 'attack') return `${actor}攻击${unitName(cmd.targetId)}`;
      const skill = tables.skills.find((row) => row.id === cmd.skillId)?.name ?? cmd.skillId;
      const target = cmd.targetId ? '对' + unitName(cmd.targetId) : '';
      return `${actor}${target}施放${skill}`;
    }
    case 'ActionSkipped':
      return `${unitName(event.actorId)}因${event.reason === 'stun' ? '眩晕' : '阵亡'}跳过行动`;
    case 'ActionFizzled':
      return `${unitName(event.actorId)}没有可用目标，行动取消`;
    case 'CommandFallback':
      return `${unitName(event.actorId)}改用普攻`;
    case 'Damage': {
      const crit = event.crit ? '暴击！' : '';
      const target = unitName(event.targetId);
      if (event.absorbed && !event.amount)
        return `${crit}${target}的护盾吸收了全部 ${event.absorbed} 点伤害`;
      const shield = event.absorbed ? `，护盾吸收 ${event.absorbed} 点伤害` : '';
      return `${crit}${target}损失 ${event.amount} 点生命${shield}`;
    }
    case 'Heal':
      return `${unitName(event.targetId)}回复 ${event.amount} 点生命`;
    case 'StatusApplied': {
      const target = unitName(event.targetId);
      if (event.status === 'burn') return `${target}受到灼烧（${event.stacks} 层）`;
      if (event.status === 'shield') return `${target}获得护盾（${event.value} 点）`;
      if (event.status === 'stun') return `${target}陷入眩晕`;
      return `${target}获得${statusName(event.status)}`;
    }
    case 'StatusResisted':
      return `${unitName(event.targetId)}抵抗了${statusName(event.status)}`;
    case 'StatusExpired':
      return `${unitName(event.targetId)}的${statusName(event.status)}消退`;
    case 'Death':
      return `${unitName(event.unitId)}阵亡`;
    case 'BattleEnd':
      return { player: '我方获胜', enemy: '敌方获胜', draw: '平局' }[event.result];
    case 'CooldownChange':
    case 'MpChange':
    case 'StatusDurationChanged':
    case 'RoundEnd':
      return undefined;
  }
}
