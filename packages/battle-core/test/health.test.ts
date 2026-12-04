import { describe, expect, it, vi } from 'vitest';
import { resolveBurn, resolveSkillHit } from '../src/index.ts';
import { applySkillEffects } from '../src/skill-effects.ts';
import type { Element, RoundEvent, Side, SkillHit, StatusInstance, Unit } from '../src/index.ts';

function unit(side: Side): Unit {
  return {
    id: side + '_0',
    species: 'test_unit',
    side,
    slot: 0,
    level: 10,
    element: 'none',
    stats: { maxHp: 2000, maxMp: 20, atk: 100, matk: 40, def: 100, mdef: 20, spd: 60, crit: 0 },
    hp: 2000,
    mp: 20,
    skills: [],
    statuses: [],
    cooldowns: {},
    ai: 'manual',
    defending: false,
    alive: true,
  };
}

function hit(): SkillHit {
  const neutral = { front: 1000, back: 1000 };
  const formation = { dealtPermille: neutral, takenPermille: neutral };
  return {
    source: unit('player'),
    target: unit('enemy'),
    skill: { kind: 'attack', damageType: 'physical', element: 'none', powerPermille: 1000 },
    formations: { player: formation, enemy: formation },
  };
}

function rolls(...values: number[]) {
  let i = 0;
  return {
    next: vi.fn(() => {
      if (i >= values.length) throw new Error('额外的随机数抽取');
      return values[i++];
    }),
  };
}

function shield(value: number): StatusInstance {
  return { id: 'shield', value, stacks: 1, remaining: 2, sourceId: 'enemy_0' };
}

function damage(input: SkillHit, critRoll = 0.5, varianceRoll = 0.5) {
  const rng = rolls(critRoll, varianceRoll);
  const result = resolveSkillHit(input, rng);
  expect(rng.next).toHaveBeenCalledTimes(2);
  const event = result.events[0];
  if (event?.t !== 'Damage') throw new Error('期望 Damage 事件');
  return event;
}

describe('battle-spec §12 验收用例 1–7', () => {
  it('1 火克金，100 攻对 100 防，伤害 62', () => {
    const input = hit();
    input.skill.element = 'fire';
    input.target.element = 'metal';
    expect(damage(input)).toMatchObject({
      amount: 62,
      absorbed: 0,
      crit: false,
      elem: 'strong',
      hpAfter: 1938,
    });
  });
  it('2 攻 40、威力 1200、防 20，暴击伤害 60', () => {
    const input = hit();
    input.source.stats.atk = 40;
    input.source.stats.crit = 75;
    input.target.stats.def = 20;
    input.skill.powerPermille = 1200;
    expect(damage(input)).toMatchObject({ amount: 60, crit: true, elem: 'even' });
  });
  it('3 零基础防御取有效防御 1，等级差下限 850‰，伤害 84', () => {
    const input = hit();
    input.target.stats.def = 0;
    input.target.level = 20;
    expect(damage(input).amount).toBe(84);
  });
  it('4 攻 1 对防 1000，伤害保底 1', () => {
    const input = hit();
    input.source.stats.atk = 1;
    input.target.stats.def = 1000;
    expect(damage(input).amount).toBe(1);
  });
  it('5 火克金的目标防御时，伤害 31', () => {
    const input = hit();
    input.skill.element = 'fire';
    input.target.element = 'metal';
    input.target.defending = true;
    expect(damage(input).amount).toBe(31);
  });
  it('6 护盾 30 承受 50，吸收 30、扣血 20，移除耗尽的护盾', () => {
    const input = hit();
    input.target.statuses = [shield(30)];
    const before = structuredClone(input);
    const result = resolveSkillHit(input, rolls(0.5, 0.5));
    expect(result.events).toEqual([
      {
        t: 'Damage',
        sourceId: 'player_0',
        targetId: 'enemy_0',
        amount: 20,
        absorbed: 30,
        crit: false,
        elem: 'even',
        hpAfter: 1980,
      },
      { t: 'StatusExpired', targetId: 'enemy_0', status: 'shield' },
    ]);
    expect(result.target.hp).toBe(1980);
    expect(result.target.statuses).toEqual([]);
    expect(input).toEqual(before);
  });
  it('7 浮动随机数两端得到 950‰ 与 1050‰', () => {
    const input = hit();
    input.source.stats.atk = 2000;
    expect(damage(input, 0.5, 0).amount).toBe(950);
    expect(damage(input, 0.5, 0.999999).amount).toBe(1050);
  });
});

describe('battle-spec §6 属性、阵型与倍率顺序', () => {
  it.each([
    ['metal', 'wood'],
    ['wood', 'earth'],
    ['earth', 'water'],
    ['water', 'fire'],
    ['fire', 'metal'],
  ] as const)('%s 克 %s，反向被克；技能五行独立于单位五行', (first, second) => {
    const input = hit();
    input.skill.element = first;
    input.target.element = second;
    expect(damage(input)).toMatchObject({ amount: 62, elem: 'strong' });
    input.skill.element = second;
    input.target.element = first;
    expect(damage(input)).toMatchObject({ amount: 40, elem: 'weak' });
  });
  it.each([
    ['fire', 'fire'],
    ['metal', 'earth'],
    ['none', 'fire'],
    ['fire', 'none'],
  ] as [Element, Element][])('%s 对 %s 为中性', (first, second) => {
    const input = hit();
    input.skill.element = first;
    input.target.element = second;
    expect(damage(input)).toMatchObject({ amount: 50, elem: 'even' });
  });
  it('按物理或法术挑选攻防，属性修正后最低为 1', () => {
    const input = hit();
    input.skill.damageType = 'magic';
    expect(damage(input).amount).toBe(33);
    input.modifiers = { attackStatPermille: 500, defenseStatPermille: -2000 };
    expect(damage(input).amount).toBe(59);
    input.modifiers.attackStatPermille = -2000;
    expect(damage(input).amount).toBe(1);
  });
  it('攻方等级优势封顶 1150‰，增减伤合计限制在 200–3000‰', () => {
    const input = hit();
    input.source.level = 20;
    expect(damage(input).amount).toBe(57);
    input.source.level = 10;
    input.modifiers = { damageBonusPermille: 5000, reductionPermille: 100 };
    expect(damage(input).amount).toBe(150);
    input.modifiers = { damageBonusPermille: 10, reductionPermille: 2000 };
    expect(damage(input).amount).toBe(10);
  });
  it('暴击概率按百分点加成、夹到 0–75 并使用严格小于，每次先抽暴击再抽浮动', () => {
    const input = hit();
    input.source.stats.crit = 10;
    input.modifiers = { critPoints: 15 };
    expect(damage(input, 0.249, 0.99)).toMatchObject({ crit: true, amount: 78 });
    expect(damage(input, 0.25)).toMatchObject({ crit: false });
    input.modifiers.critPoints = 999;
    expect(damage(input, 0.75)).toMatchObject({ crit: false });
    expect(damage(input, 0.749)).toMatchObject({ crit: true });
    input.modifiers.critPoints = -50;
    expect(damage(input, 0)).toMatchObject({ crit: false });
  });
  it('不同阵营取自己的阵型，槽 2 与 3 分属前后排，每一步单独向下取整', () => {
    const input = hit();
    input.source = { ...unit('enemy'), slot: 2, level: 13 };
    input.target = { ...unit('player'), slot: 3, element: 'metal', defending: true };
    input.source.stats.atk = 54;
    input.source.stats.crit = 75;
    input.target.stats.def = 31;
    input.skill.element = 'fire';
    input.skill.powerPermille = 1250;
    input.formations.enemy = {
      dealtPermille: { front: 1100, back: 900 },
      takenPermille: { front: 800, back: 700 },
    };
    input.formations.player = {
      dealtPermille: { front: 800, back: 600 },
      takenPermille: { front: 950, back: 1050 },
    };
    input.modifiers = {
      attackStatPermille: 170,
      defenseStatPermille: -110,
      damageBonusPermille: 200,
      reductionPermille: 60,
    };
    // 中间值依次为 78750、62007、77508、82158、123237、126071、138678、145611、165996、82998。
    expect(damage(input, 0.5, 0.73).amount).toBe(82);
    input.source.slot = 3;
    input.target.slot = 2;
    expect(damage(input, 0.5, 0.73).amount).toBe(61);
  });
});

describe('battle-spec §6、§7、§11 治疗、灼烧和死亡', () => {
  it.each([
    { chancePermille: 501, resisted: true },
    { chancePermille: 500, resisted: false },
  ])(
    '§12 用例 8：固定抽取 0.5，只有命中韧性目标的眩晕才发出抵抗事件（$chancePermille‰）',
    ({ chancePermille, resisted }) => {
      const { source, target, skill } = hit();
      const tenacity = { id: 'tenacity', sourceId: target.id, remaining: 1, stacks: 1, value: 0 };
      target.statuses = [tenacity];
      const rng = rolls(0.5);
      const events: RoundEvent[] = [];
      const result = applySkillEffects(
        source,
        target,
        {
          ...skill,
          target: 'enemySingle',
          effects: [{ type: 'status', status: 'stun', chancePermille, duration: 1 }],
        },
        { statuses: [{ id: 'stun', kind: 'control', durationUnit: 'actions' }] },
        rng,
        events,
      );
      expect(rng.next).toHaveBeenCalledTimes(1);
      expect(result.statuses).toEqual([tenacity]);
      expect(events).toEqual(
        resisted ? [{ t: 'StatusResisted', targetId: target.id, status: 'stun' }] : [],
      );
    },
  );

  it('治疗按有效法攻取整，限制到生命上限，满血回复 0，无随机抽取', () => {
    const input = hit();
    input.target = { ...unit('player'), slot: 1, id: 'player_1' };
    input.skill = { kind: 'heal', element: 'wood', powerPermille: 600 };
    input.source.stats.matk = 23;
    input.modifiers = { attackStatPermille: 100 };
    input.target.hp = 100;
    input.target.defending = true;
    expect(resolveSkillHit(input, rolls()).events).toEqual([
      { t: 'Heal', sourceId: 'player_0', targetId: 'player_1', amount: 15, hpAfter: 115 },
    ]);
    input.target.hp = 1998;
    const result = resolveSkillHit(input, rolls());
    expect(result.target.hp).toBe(2000);
    expect(result.events[0]).toMatchObject({ amount: 2, hpAfter: 2000 });
    expect(resolveSkillHit({ ...input, target: result.target }, rolls()).events[0]).toMatchObject({
      amount: 0,
      hpAfter: 2000,
    });
  });
  it('死亡单位不行动且无法复活，辅助技能没有直接生命事件', () => {
    const input = hit();
    const dead = { ...input.target, hp: 0, alive: false };
    input.skill.kind = 'heal';
    expect(resolveSkillHit({ ...input, target: dead }, rolls())).toEqual({
      target: dead,
      events: [],
    });
    expect(resolveSkillHit({ ...input, source: dead }, rolls()).events).toEqual([]);
    input.skill.kind = 'support';
    expect(resolveSkillHit(input, rolls()).events).toEqual([]);
  });
  it('部分消耗的护盾保留余量，恰好耗尽时生命不变', () => {
    const input = hit();
    const speed = { id: 'spd_up', value: 100, remaining: 2, stacks: 1, sourceId: 'enemy_1' };
    input.target.statuses = [shield(100), speed];
    const first = resolveSkillHit(input, rolls(0.5, 0.5));
    expect(first.events).toHaveLength(1);
    expect(first.events[0]).toMatchObject({ amount: 0, absorbed: 50, hpAfter: 2000 });
    expect(first.target.statuses).toEqual([shield(50), speed]);
    expect(input.target.statuses[0].value).toBe(100);
    const next = resolveSkillHit({ ...input, target: first.target }, rolls(0.5, 0.5));
    expect(next.target.hp).toBe(2000);
    expect(next.target.statuses).toEqual([speed]);
    expect(next.events[1].t).toBe('StatusExpired');
  });
  it('灼烧先取整再乘层数，使用快照并绕过防御。护盾吸收后致死则清空全部状态', () => {
    const target = unit('enemy');
    target.hp = 30;
    target.defending = true;
    target.statuses = [
      { id: 'burn', value: 0, remaining: 3, stacks: 3, snapshotAtk: 83, sourceId: 'player_4' },
      shield(29),
      { id: 'stun', value: 0, remaining: 1, stacks: 1, sourceId: 'player_3' },
    ];
    const before = structuredClone(target);
    const result = resolveBurn(target, 250);
    expect(result.events).toEqual([
      {
        t: 'Damage',
        sourceId: 'player_4',
        targetId: 'enemy_0',
        amount: 30,
        absorbed: 29,
        crit: false,
        elem: 'even',
        hpAfter: 0,
      },
      { t: 'StatusExpired', targetId: 'enemy_0', status: 'shield' },
      { t: 'Death', unitId: 'enemy_0' },
    ]);
    expect(result.target).toMatchObject({ hp: 0, alive: false, statuses: [] });
    expect(target).toEqual(before);
    expect(resolveBurn(result.target, 250).events).toEqual([]);
    target.hp = 100;
    expect(resolveBurn(target, 250).target.hp).toBe(69);
  });
  it('没有灼烧时保持原状，低快照的持续伤害允许为零', () => {
    const target = unit('enemy');
    expect(resolveBurn(target, 250)).toEqual({ target, events: [] });
    target.statuses = [
      { id: 'burn', sourceId: 'player_0', value: 0, remaining: 2, stacks: 3, snapshotAtk: 3 },
    ];
    expect(resolveBurn(target, 250).events[0]).toMatchObject({ amount: 0, hpAfter: 2000 });
  });
  it('缺少攻击类型或灼烧快照时报告缺失字段', () => {
    const input = hit();
    delete input.skill.damageType;
    expect(() => resolveSkillHit(input, rolls())).toThrow(/damageType/);
    input.target.statuses = [
      { id: 'burn', sourceId: input.source.id, stacks: 1, remaining: 1, value: 0 },
    ];
    expect(() => resolveBurn(input.target, 250)).toThrow(/snapshotAtk/);
  });
});
