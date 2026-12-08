// 把 battle-core 事件翻译成视听反馈（音效、特效、打击节奏）。只读事件，不计算任何战斗结果。
// 节奏参数沿用原型《山海灵契》（docs/reference/game-01/docs/GDD.md「战斗与养成反馈」）。
import type { BattleState, RoundEvent } from '@wanlinglu/battle-core';
import type { Tables } from '@wanlinglu/data';
import type { SoundId } from './sound.ts';

export const impactTiming = {
  /** 命中时攻受双方立绘停顿；伤害字和界面照常运行。 */
  hitstopMs: 55,
  /** 目标闪白的绘制帧数；2 倍速减为 1 帧。 */
  flashFrames: 2,
  /** 受击挤压的起始横纵缩放，在 recoveryMs 内弹回。 */
  squashX: 1.22,
  squashY: 0.8,
  recoveryMs: 150,
  /** 重击震屏：随机微震从 shakePx 衰减到零。 */
  shakePx: 5,
  shakeMs: 200,
  /** 暴击音高。 */
  criticalPitch: 0.85,
} as const;

export type VfxId = 'slash' | 'magic' | 'crit' | 'buff';

export interface Cue {
  sound: SoundId;
  pitch: number;
  /** 特效与节奏落在哪个单位上；胜利等全场提示没有单位。 */
  unitId?: string;
  vfx?: VfxId;
  /** accent：只有声音与特效；impact：再加顿帧、闪白与挤压；heavy：再加震屏。 */
  rhythm: 'accent' | 'impact' | 'heavy';
  /** impact / heavy 时一同停顿的出手者。 */
  sourceId?: string;
}

/**
 * 按事件顺序读取反馈。伤害事件本身不带招式，所以记住最近一次 ActionStart 的招式性质
 * 来区分物攻与法术。回合开始、结束时清空，回合末的持续伤害按物攻处理。
 */
export function createCueReader(tables: Pick<Tables, 'skills' | 'species'>) {
  const skills = new Map(tables.skills.map((skill) => [skill.id, skill]));
  const bosses = new Set(tables.species.filter((s) => s.isBoss).map((s) => s.id));
  let magic = false;

  return function read(event: RoundEvent, state: BattleState): Cue | undefined {
    switch (event.t) {
      case 'RoundStart':
      case 'RoundEnd':
        magic = false;
        return undefined;
      case 'ActionStart': {
        const skill = event.cmd.type === 'skill' ? skills.get(event.cmd.skillId) : undefined;
        magic = skill?.damageType === 'magic';
        // 法术与辅助招式起手时脚下亮起法阵；物攻只有冲刺动作。
        if (skill && (magic || skill.kind !== 'attack'))
          return {
            sound: 'sfx_magic',
            pitch: 1,
            unitId: event.actorId,
            vfx: 'magic',
            rhythm: 'accent',
          };
        return undefined;
      }
      case 'Damage': {
        const hit = { unitId: event.targetId, sourceId: event.sourceId };
        if (!event.amount && event.absorbed)
          return { ...hit, sound: 'sfx_hit', pitch: 1, vfx: 'buff', rhythm: 'impact' };
        if (event.crit)
          return {
            ...hit,
            sound: 'sfx_crit',
            pitch: impactTiming.criticalPitch,
            vfx: 'crit',
            rhythm: 'heavy',
          };
        const source = state.units.find((unit) => unit.id === event.sourceId);
        const heavy = !!source && bosses.has(source.species);
        if (magic)
          return {
            ...hit,
            sound: 'sfx_magic',
            pitch: 1,
            vfx: 'magic',
            rhythm: heavy ? 'heavy' : 'impact',
          };
        return {
          ...hit,
          sound: 'sfx_hit',
          pitch: 1,
          vfx: 'slash',
          rhythm: heavy ? 'heavy' : 'impact',
        };
      }
      case 'Heal':
        return {
          sound: 'sfx_heal',
          pitch: 1,
          unitId: event.targetId,
          vfx: 'buff',
          rhythm: 'accent',
        };
      case 'StatusApplied':
        return {
          sound: 'sfx_magic',
          pitch: 1.1,
          unitId: event.targetId,
          vfx: 'buff',
          rhythm: 'accent',
        };
      case 'BattleEnd':
        return event.result === 'player'
          ? { sound: 'sfx_success', pitch: 1, rhythm: 'accent' }
          : undefined;
      default:
        return undefined;
    }
  };
}
