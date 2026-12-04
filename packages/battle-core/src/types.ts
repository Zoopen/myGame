import type { HealthEvent, SkillHit } from './health.ts';

export type Element = 'metal' | 'wood' | 'water' | 'fire' | 'earth' | 'none';
export type Side = 'player' | 'enemy';
export type Slot = 0 | 1 | 2 | 3 | 4;

export const statKeys = ['maxHp', 'maxMp', 'atk', 'matk', 'def', 'mdef', 'spd', 'crit'] as const;
export type Stats = Record<(typeof statKeys)[number], number>;

export interface StatusInstance {
  id: string;
  stacks: number;
  remaining: number;
  value: number;
  sourceId: string;
  snapshotAtk?: number;
}

export interface Unit {
  id: string;
  species: string;
  side: Side;
  slot: Slot;
  level: number;
  element: Element;
  stats: Stats;
  hp: number;
  mp: number;
  skills: string[];
  statuses: StatusInstance[];
  cooldowns: Record<string, number>;
  ai: string;
  defending: boolean;
  alive: boolean;
}

export type Command =
  | { type: 'attack'; actorId: string; targetId: string }
  | { type: 'skill'; actorId: string; skillId: string; targetId?: string }
  | { type: 'defend'; actorId: string };

export type RoundCommand = Command;

export interface Targeting {
  target: 'enemySingle' | 'enemyAll' | 'allySingle' | 'allyAll' | 'self' | 'allyLowestHp';
  range?: 'melee' | 'ranged';
}

export type Formation = SkillHit['formations'][Side] & { spdModPermille: number };
export type SkillEffect =
  | { type: 'status'; status: string; chancePermille: number; duration: number; stacks?: number }
  | { type: 'shield'; pctPermille: number; duration: number }
  | { type: 'statMod'; stat: keyof Stats; modPermille: number; duration: number };

type SkillPower = SkillHit['skill'] & Targeting;
interface CastFields {
  mpCost: number;
  cooldown: number;
  effects: readonly SkillEffect[];
}
export type BattleSkill = SkillPower & { id: string } & CastFields;
export type AiTarget = 'lowestHpPct' | 'frontFirst' | 'random';
export interface AiPriority {
  skill: string | { select: 'firstHeal' | 'strongestAttack' };
  allyHpBelowPermille?: number;
  target: AiTarget;
}
export interface AiProfile {
  id: string;
  priorities: readonly AiPriority[];
  fallbackTarget: AiTarget;
}

export interface RoundRules {
  basicAttack: SkillPower & { effects?: readonly SkillEffect[] };
  // 旧回合快照仅携带普攻定义。
  skills?: readonly BattleSkill[];
  aiProfiles?: readonly AiProfile[];
  formations: Record<Side, Formation>;
  statuses: readonly {
    id: string;
    durationUnit: 'rounds' | 'actions';
    kind?: 'control' | 'buff' | 'debuff' | 'dot' | 'protect';
    maxStacks?: number;
    dotRatioPermille?: number;
  }[];
}

export type BattleResult = Side | 'draw';
export type RoundEvent =
  | HealthEvent
  | { t: 'RoundStart'; round: number; order: string[] }
  | { t: 'ActionStart'; actorId: string; cmd: Command }
  | { t: 'ActionSkipped'; actorId: string; reason: 'stun' | 'dead' }
  | { t: 'ActionFizzled'; actorId: string }
  | { t: 'CommandFallback'; actorId: string }
  | { t: 'StatusResisted'; targetId: string; status: string }
  | ({ t: 'StatusApplied'; targetId: string; status: string } & Omit<StatusInstance, 'id'>)
  | { t: 'StatusDurationChanged'; targetId: string; status: string; remaining: number }
  | { t: 'CooldownChange'; unitId: string; skillId: string; remaining: number }
  | { t: 'MpChange'; unitId: string; delta: number; mpAfter: number }
  | { t: 'RoundEnd'; round: number; rngState: number }
  | { t: 'BattleEnd'; result: BattleResult; round: number };

interface SpeciesDefinition {
  id: string;
  base: Stats;
  growthX10: Stats;
  element: Element;
  skills: readonly string[];
  ai: string;
}

export interface UnitSetup {
  species: string;
  level: number;
  slot: number;
  quality?: string;
}

export interface BattleSetup {
  formationIds?: Partial<Record<Side, string>>;
  tables: {
    species: readonly SpeciesDefinition[];
    quality: readonly { id: string; permille: number }[];
    levels: readonly { level: number }[];
    skills?: readonly (SkillPower & { id: string } & Partial<CastFields>)[];
    formations?: readonly (Formation & { id: string })[];
    statuses?: RoundRules['statuses'];
    // T1–T6 的数据表只登记了档案 ID。
    aiProfiles?: readonly ({ id: string } & Partial<AiProfile>)[];
  };
  player: readonly UnitSetup[];
  enemy: readonly UnitSetup[];
}

export interface BattleState {
  rules?: RoundRules;
  result?: BattleResult;
  round: number;
  rngState: number;
  units: Unit[];
}
