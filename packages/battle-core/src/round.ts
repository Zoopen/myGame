import { chooseAiCommand } from './ai.ts';
import { resolveBurn } from './health.ts';
import { createRng } from './rng.ts';
import { resolveSkillAction } from './skill-action.ts';
import { statModifier, statusApplied } from './skill-effects.ts';
import { byPosition } from './targeting.ts';
import type {
  BattleResult,
  BattleState,
  RoundCommand,
  RoundEvent,
  RoundRules,
  Unit,
} from './types.ts';

export function getActionOrder(
  units: readonly Unit[],
  formations: RoundRules['formations'],
  rng: { next(): number },
): string[] {
  return units
    .filter((u) => u.alive)
    .sort(byPosition)
    .map((unit, index) => {
      const modifier = formations[unit.side].spdModPermille + statModifier(unit, 'spd');
      const speed = Math.min(250, Math.floor((unit.stats.spd * (1000 + modifier)) / 1000));
      return { id: unit.id, speed, tie: rng.next(), index };
    })
    .sort((a, b) => b.speed - a.speed || b.tie - a.tie || a.index - b.index)
    .map((entry) => entry.id);
}

function outcome(units: readonly Unit[]): BattleResult | undefined {
  const player = units.some((u) => u.alive && u.side === 'player');
  const enemy = units.some((u) => u.alive && u.side === 'enemy');
  if (player && enemy) return undefined;
  if (player) return 'player';
  return enemy ? 'enemy' : 'draw';
}

function restoreMp(unit: Unit, amount: number, events: RoundEvent[]) {
  const delta = Math.min(unit.stats.maxMp - unit.mp, amount);
  if (delta > 0) {
    unit.mp += delta;
    events.push({ t: 'MpChange', unitId: unit.id, delta, mpAfter: unit.mp });
  }
}

function finishRound(units: Unit[], rules: RoundRules, events: RoundEvent[]) {
  // 灼烧按整个战场结算完毕，再处理持续时间。双方可在这一阶段同时阵亡。
  for (const [index, unit] of units.entries()) {
    if (!unit.alive || !unit.statuses.some((s) => s.id === 'burn')) continue;
    const ratio = rules.statuses.find((s) => s.id === 'burn')?.dotRatioPermille;
    if (ratio === undefined) throw new Error('灼烧配置缺少 dotRatioPermille');
    const result = resolveBurn(unit, ratio);
    units[index] = result.target;
    events.push(...result.events);
  }
  for (const unit of units) {
    if (!unit.alive) continue;
    unit.statuses = unit.statuses.flatMap((status) => {
      const definition = rules.statuses.find((s) => s.id === status.id);
      if (!definition) throw new Error('未知状态：' + status.id);
      if (definition.durationUnit === 'actions') return [status];
      if (status.remaining > 1) {
        const remaining = status.remaining - 1;
        events.push({
          t: 'StatusDurationChanged',
          targetId: unit.id,
          status: status.id,
          remaining,
        });
        return [{ ...status, remaining }];
      }
      events.push({ t: 'StatusExpired', targetId: unit.id, status: status.id });
      return [];
    });
  }
  for (const unit of units) {
    unit.cooldowns = Object.fromEntries(
      Object.keys(unit.cooldowns)
        .sort()
        .map((id) => {
          const remaining = Math.max(0, unit.cooldowns[id] - 1);
          if (remaining !== unit.cooldowns[id])
            events.push({ t: 'CooldownChange', unitId: unit.id, skillId: id, remaining });
          return [id, remaining];
        }),
    );
  }
  for (const unit of units) {
    if (unit.alive)
      restoreMp(unit, Math.max(1, Math.floor((unit.stats.maxMp * 50) / 1000)), events);
  }
}

function skipStunned(unit: Unit, events: RoundEvent[]): boolean {
  const stun = unit.statuses.find((s) => s.id === 'stun');
  if (!stun) return false;
  events.push({ t: 'ActionSkipped', actorId: unit.id, reason: 'stun' });
  // 眩晕最多一层，按行动消耗，韧性从此次跳过开始生效。
  events.push({ t: 'StatusExpired', targetId: unit.id, status: 'stun' });
  if (unit.statuses.some((s) => s.id === 'tenacity'))
    events.push({ t: 'StatusExpired', targetId: unit.id, status: 'tenacity' });
  unit.statuses = unit.statuses.filter((s) => s.id !== 'stun' && s.id !== 'tenacity');
  const tenacity = { id: 'tenacity', value: 0, stacks: 1, remaining: 1, sourceId: unit.id };
  unit.statuses.push(tenacity);
  events.push(statusApplied(unit.id, tenacity));
  return true;
}

function collectCommands(
  units: readonly Unit[],
  commands: readonly RoundCommand[],
  rules: RoundRules,
  autoBattle: boolean,
  rng: { next(): number },
) {
  const orders = new Map<string, RoundCommand>();
  for (const cmd of commands) {
    if (orders.has(cmd.actorId) || !units.some((u) => u.alive && u.id === cmd.actorId))
      throw new Error('指令行动者重复或无效：' + cmd.actorId);
    if (cmd.type !== 'attack' && cmd.type !== 'defend' && cmd.type !== 'skill')
      throw new Error('未知回合指令');
    orders.set(cmd.actorId, cmd);
  }
  for (const unit of units) {
    if (!unit.alive || orders.has(unit.id)) continue;
    const profileId = autoBattle && unit.side === 'player' ? 'auto' : unit.ai;
    if (profileId === 'manual') throw new Error('缺少行动指令：' + unit.id);
    orders.set(unit.id, chooseAiCommand(units, unit, profileId, rules, rng));
  }
  return orders;
}

export function resolveRound(
  state: BattleState,
  commands: readonly RoundCommand[],
  { autoBattle = false }: { autoBattle?: boolean } = {},
): { state: BattleState; events: RoundEvent[] } {
  if (state.result) return { state, events: [] };
  const previousResult = outcome(state.units) ?? (state.round >= 30 ? 'draw' : undefined);
  if (previousResult)
    return {
      state: { ...state, result: previousResult },
      events: [{ t: 'BattleEnd', result: previousResult, round: state.round }],
    };
  const rules = state.rules;
  if (!rules) throw new Error('缺少回合配置，请使用技能、阵型和状态表创建战斗');
  const rng = createRng(state.rngState);
  const round = state.round + 1;
  const units = state.units.map((u) => ({ ...u })).sort(byPosition);
  const orders = collectCommands(units, commands, rules, autoBattle, rng);
  const order = getActionOrder(units, rules.formations, rng);
  const events: RoundEvent[] = [{ t: 'RoundStart', round, order }];
  const indexById = new Map(units.map((u, i) => [u.id, i]));
  let result: BattleResult | undefined;
  for (const id of order) {
    const actor = units[indexById.get(id)!];
    if (!actor.alive) {
      events.push({ t: 'ActionSkipped', actorId: id, reason: 'dead' });
      continue;
    }
    if (skipStunned(actor, events)) continue;
    actor.defending = false;
    const cmd = orders.get(id)!;
    if (cmd.type === 'defend') {
      events.push({ t: 'ActionStart', actorId: id, cmd: { ...cmd } });
      actor.defending = true;
      restoreMp(actor, Math.floor((actor.stats.maxMp * 100) / 1000), events);
    } else {
      resolveSkillAction(state.units, units, actor, cmd, rules, rng, events);
    }
    result = outcome(units);
    if (result) break;
  }
  if (!result) {
    finishRound(units, rules, events);
    result = outcome(units) ?? (round >= 30 ? 'draw' : undefined);
  }
  const next: BattleState = { ...state, units, round, rngState: rng.state };
  events.push({ t: 'RoundEnd', round, rngState: rng.state });
  if (result) {
    next.result = result;
    events.push({ t: 'BattleEnd', round, result });
  }
  return { state: next, events };
}
