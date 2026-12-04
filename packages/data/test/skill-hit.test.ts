import { expect, it } from 'vitest';
import { createBattle, createRng, resolveSkillHit } from '@wanlinglu/battle-core';
import { createStageSetup, loadTables } from '../src/index.ts';

it('battle-spec §6、§11：用关卡单位、实际技能和阵型结算一次受伤与治疗', () => {
  const tables = loadTables();
  const battle = createBattle(createStageSetup(tables, '1-1'), 42);
  const [hero, fox, sprout] = battle.units;
  const rng = createRng(battle.rngState);
  const formations = {
    player: tables.formations.find((row) => row.id === 'spear')!,
    enemy: tables.formations.find((row) => row.id === 'turtle')!,
  };
  const claw = tables.skills.find((row) => row.id === 'flame_claw')!;
  const basic = tables.skills.find((row) => row.id === 'basic_attack')!;
  const heal = tables.skills.find((row) => row.id === 'dew_spell')!;

  const struck = resolveSkillHit({ source: fox, target: sprout, skill: claw, formations }, rng);
  expect(struck.events[0]).toMatchObject({
    t: 'Damage',
    sourceId: fox.id,
    targetId: sprout.id,
    hpAfter: struck.target.hp,
  });
  expect(struck.target.hp).toBeLessThan(sprout.hp);
  const wounded = resolveSkillHit(
    { source: struck.target, target: fox, skill: basic, formations },
    rng,
  );
  expect(wounded.target.hp).toBeLessThan(fox.hp);
  const beforeHeal = rng.state;
  const healed = resolveSkillHit(
    { source: hero, target: wounded.target, skill: heal, formations },
    rng,
  );
  expect(healed.events[0]).toMatchObject({
    t: 'Heal',
    sourceId: hero.id,
    targetId: fox.id,
    hpAfter: healed.target.hp,
  });
  expect(healed.target.hp).toBeGreaterThan(wounded.target.hp);
  expect(healed.target.hp).toBeLessThanOrEqual(fox.stats.maxHp);
  expect(rng.state).toBe(beforeHeal);
  expect(fox.hp).toBe(fox.stats.maxHp);
});
