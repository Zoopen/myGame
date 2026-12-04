import { createBattle, resolveRound } from '@wanlinglu/battle-core';
import type { BattleState, Command } from '@wanlinglu/battle-core';
import { createStageSetup } from '@wanlinglu/data';
import type { Tables } from '@wanlinglu/data';

// 使用 T8 的固定战例，让首次观看就能看到护盾吸收和灼烧叠层。
export const demoStageId = '1-1';

export function createDemo(tables: Tables) {
  return createBattle(
    {
      ...createStageSetup(tables, demoStageId),
      player: [
        { species: 'xuangui', level: 1, slot: 0 },
        { species: 'bifang', level: 1, slot: 1 },
      ],
    },
    42,
  );
}

export function resolveDemoRound(state: BattleState) {
  const commands: Command[] =
    state.round === 0 ? [{ type: 'skill', actorId: 'player_0', skillId: 'shell_guard' }] : [];
  return resolveRound(state, commands, { autoBattle: true });
}
