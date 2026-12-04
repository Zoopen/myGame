import { byPosition } from './targeting.ts';
import type { BattleState, RoundEvent, StatusInstance, Unit } from './types.ts';

function copyReplayState(state: BattleState): BattleState {
  return {
    ...state,
    units: state.units.map((u) => ({
      ...u,
      cooldowns: { ...u.cooldowns },
      statuses: u.statuses.map((s) => ({ ...s })),
    })),
  };
}

export function replayEvents(initial: BattleState, events: readonly RoundEvent[]): BattleState {
  return applyEvents(initial, events);
}

export function replayFrames(initial: BattleState, events: readonly RoundEvent[]): BattleState[] {
  const frames: BattleState[] = [];
  applyEvents(initial, events, frames);
  return frames;
}

function applyEvents(initial: BattleState, events: readonly RoundEvent[], frames?: BattleState[]) {
  if (!events.length) return initial;
  const state = copyReplayState(initial);
  const { units } = state;
  const byId = new Map(units.map((u) => [u.id, u]));
  function unit(id: string): Unit {
    const found = byId.get(id);
    if (!found) throw new Error('事件引用了未知单位：' + id);
    return found;
  }
  function status(target: Unit, id: string) {
    const found = target.statuses.find((s) => s.id === id);
    if (!found) throw new Error('事件引用了不存在的状态：' + target.id + '/' + id);
    return found;
  }

  let roundOpen = false;
  for (const e of events) {
    if (state.result) throw new Error('BattleEnd 之后出现了多余事件');
    if (!roundOpen && e.t !== 'RoundStart' && e.t !== 'BattleEnd')
      throw new Error('回放缺少 RoundStart');
    switch (e.t) {
      case 'RoundStart':
        if (roundOpen) throw new Error('上一回合缺少 RoundEnd');
        if (e.round !== state.round + 1) throw new Error('回放回合号不连续');
        roundOpen = true;
        state.round = e.round;
        units.sort(byPosition);
        break;
      case 'ActionStart':
        unit(e.actorId).defending = e.cmd.type === 'defend';
        break;
      case 'ActionFizzled':
        unit(e.actorId).defending = false;
        break;
      case 'Damage': {
        const target = unit(e.targetId);
        target.hp = e.hpAfter;
        if (e.absorbed) status(target, 'shield').value -= e.absorbed;
        break;
      }
      case 'Heal':
        unit(e.targetId).hp = e.hpAfter;
        break;
      case 'MpChange':
        unit(e.unitId).mp = e.mpAfter;
        break;
      case 'CooldownChange':
        unit(e.unitId).cooldowns[e.skillId] = e.remaining;
        break;
      case 'StatusApplied': {
        const list = unit(e.targetId).statuses;
        const next: StatusInstance = {
          id: e.status,
          stacks: e.stacks,
          remaining: e.remaining,
          value: e.value,
          sourceId: e.sourceId,
        };
        if (e.snapshotAtk !== undefined) next.snapshotAtk = e.snapshotAtk;
        const index = list.findIndex((s) => s.id === e.status);
        if (index === -1) list.push(next);
        else list[index] = next;
        break;
      }
      case 'StatusDurationChanged':
        status(unit(e.targetId), e.status).remaining = e.remaining;
        break;
      case 'StatusExpired': {
        const target = unit(e.targetId);
        target.statuses = target.statuses.filter((s) => s.id !== e.status);
        break;
      }
      case 'Death': {
        const target = unit(e.unitId);
        target.hp = 0;
        target.alive = false;
        target.statuses = [];
        break;
      }
      case 'RoundEnd':
        if (e.round !== state.round) throw new Error('RoundEnd 回合号不匹配');
        state.rngState = e.rngState;
        roundOpen = false;
        break;
      case 'BattleEnd':
        if (roundOpen) throw new Error('BattleEnd 前缺少 RoundEnd');
        if (e.round !== state.round) throw new Error('BattleEnd 回合号不匹配');
        state.result = e.result;
        break;
      case 'ActionSkipped':
      case 'CommandFallback':
      case 'StatusResisted':
        break;
      default:
        e satisfies never;
        throw new Error('未知战斗事件');
    }
    if (frames) frames.push(copyReplayState(state));
  }
  if (roundOpen) throw new Error('回放缺少 RoundEnd，无法恢复完整回合');
  return state;
}
