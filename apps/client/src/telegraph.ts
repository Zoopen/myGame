import { availableSkill } from '@wanlinglu/battle-core';
import type { BattleState } from '@wanlinglu/battle-core';
import type { Tables } from '@wanlinglu/data';

// 首领蓄势：首领的主动攻击技能已就绪（冷却为 0 且灵力足够）。只读取公开的冷却与灵力，不预测结果。
export function bossTelegraphs(state: BattleState, tables: Tables) {
  const bosses = new Set(tables.species.filter((s) => s.isBoss).map((s) => s.id));
  const result: { unitId: string; name: string; skill: string }[] = [];
  for (const unit of state.units) {
    if (!unit.alive || !bosses.has(unit.species)) continue;
    const ready = unit.skills.find(
      (id) => id !== 'basic_attack' && availableSkill(id, unit, state.rules)?.kind === 'attack',
    );
    if (!ready) continue;
    result.push({
      unitId: unit.id,
      name: tables.species.find((s) => s.id === unit.species)!.name,
      skill: tables.skills.find((s) => s.id === ready)?.name ?? ready,
    });
  }
  return result;
}
