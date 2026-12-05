import { describe, expect, it } from 'vitest';
import { createBattle } from '@wanlinglu/battle-core';
import { loadTables } from '@wanlinglu/data';
import {
  acceptWash,
  addExp,
  aptScore,
  autoResolve,
  baseStats,
  battleReport,
  enhance,
  equip,
  forge,
  newGame,
  petStats,
  protoConfig,
  redeemBeast,
  settle,
  startBattle,
  teamSlots,
  toggleTeam,
  wash,
} from '../src/proto/logic.ts';
import type { Pet } from '../src/proto/logic.ts';

const tables = loadTables();

describe('养成原型（docs/proto-growth.md）', () => {
  it('同一种子开局完全相同，起始队伍全部出战', () => {
    expect(newGame(7, tables)).toEqual(newGame(7, tables));
    const save = newGame(7, tables);
    expect(save.team).toEqual(save.pets.map((p) => p.id));
    for (const pet of save.pets) {
      for (const value of Object.values(pet.apt)) {
        expect(value).toBeGreaterThanOrEqual(protoConfig.aptitude.normal[0]);
        expect(value).toBeLessThanOrEqual(protoConfig.aptitude.normal[1]);
      }
    }
  });

  it('数据 §2：展示用成长公式与 battle-core 建战一致', () => {
    for (const quality of ['fan', 'ling', 'xian', 'shen']) {
      const state = createBattle(
        {
          tables,
          player: [{ species: 'jiuweihu', level: 7, slot: 0, quality }],
          enemy: [{ species: 'qingya_ling', level: 1, slot: 0 }],
        },
        1,
      );
      expect(baseStats(tables, 'jiuweihu', 7, quality)).toEqual(state.units[0].stats);
    }
  });

  it('开战时资质与灵器叠加到我方单位，敌方不受影响', () => {
    const save = newGame(3, tables);
    save.items.blank = 5;
    save.items.lingshi = 999;
    const weapon = forge(save);
    equip(save, save.team[0], weapon.id);
    const { state, slots } = startBattle(save, 'zhujing', tables);
    const pet = save.pets.find((p) => p.id === save.team[0])!;
    const unit = state.units.find((u) => u.side === 'player' && u.slot === slots[0])!;
    expect(unit.stats).toEqual(petStats(save, pet, tables));
    expect(unit.hp).toBe(unit.stats.maxHp);
    const enemy = state.units.find((u) => u.side === 'enemy')!;
    expect(enemy.stats).toEqual(baseStats(tables, enemy.species, enemy.level, 'ling'));
  });

  it('站位：前排占 0–2，后排占 3–4，一排满了挪到另一排', () => {
    const pet = (row: Pet['row']) => ({ row }) as Pet;
    expect(teamSlots([pet('front'), pet('back'), pet('front')])).toEqual([0, 3, 1]);
    expect(teamSlots([pet('back'), pet('back'), pet('back')])).toEqual([3, 4, 0]);
  });

  it('自动历练打到分出胜负，战报统计我方伤害', () => {
    const save = newGame(11, tables);
    const { state } = startBattle(save, 'zhujing', tables);
    const { final, rounds } = autoResolve(state);
    expect(final.result).toBeDefined();
    const report = battleReport(rounds, final);
    expect(report.rounds).toBe(final.round);
    if (report.result === 'player') {
      expect(Object.values(report.damage).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    }
  });

  it('胜利发经验、灵石和掉落；失败什么都不给', () => {
    const save = newGame(5, tables);
    const before = structuredClone(save);
    expect(settle(save, 'zhujing', save.team, false, tables)).toEqual({
      win: false,
      exp: 0,
      items: {},
      levelUps: [],
    });
    expect(save).toEqual(before);
    const rewards = settle(save, 'zhujing', save.team, true, tables);
    expect(rewards.items.lingshi).toBeGreaterThan(0);
    expect(save.pets[0].exp).toBe(protoConfig.zones[0].exp);
    expect(save.wins).toBe(1);
  });

  it('每胜利固定场次送一只礼品宠', () => {
    const save = newGame(9, tables);
    let gifts = 0;
    for (let i = 0; i < protoConfig.gift.everyWins * 2; i++) {
      if (settle(save, 'zhujing', save.team, true, tables).gift) gifts++;
    }
    expect(gifts).toBe(2);
    expect(save.pets).toHaveLength(protoConfig.starter.length + 2);
  });

  it('数据 §4：经验按等级表升级，满级后不再累积', () => {
    const save = newGame(1, tables);
    const pet = save.pets[0];
    addExp(pet, 100 + 348, tables);
    expect(pet.level).toBe(3);
    expect(pet.exp).toBe(0);
    addExp(pet, 10_000_000, tables);
    expect(pet.level).toBe(20);
    expect(pet.exp).toBe(0);
  });

  it('数据 §9：洗练连续未变异达到保底次数时必定变异', () => {
    const save = newGame(2, tables);
    save.items.marrow = 100;
    const petId = save.pets[0].id;
    let sinceMutant = 0;
    for (let i = 0; i < 60; i++) {
      const result = wash(save, petId, tables);
      if (result.mutant) {
        expect(sinceMutant).toBeLessThan(tables.pity.wash.pityCount);
        sinceMutant = 0;
      } else sinceMutant++;
      expect(sinceMutant).toBeLessThan(tables.pity.wash.pityCount);
    }
    expect(save.items.marrow).toBe(40);
  });

  it('洗练结果只有确认替换后才生效', () => {
    const save = newGame(4, tables);
    const pet = save.pets[0];
    const old = { ...pet.apt };
    const result = wash(save, pet.id, tables);
    expect(pet.apt).toEqual(old);
    acceptWash(save, pet.id, result);
    expect(pet.apt).toEqual(result.apt);
    expect(pet.mutant).toBe(result.mutant);
    expect(aptScore(pet)).toBeGreaterThan(0);
  });

  it('打造消耗材料，词条数由品阶决定且不重复', () => {
    const save = newGame(6, tables);
    save.items.blank = 200;
    save.items.lingshi = 100_000;
    for (let i = 0; i < 200; i++) {
      const weapon = forge(save);
      const tier = protoConfig.forge.tiers.find((t) => t.id === weapon.tier)!;
      expect(weapon.affixes).toHaveLength(tier.affixes);
      expect(new Set(weapon.affixes.map((a) => a.stat)).size).toBe(tier.affixes);
      for (const a of weapon.affixes) expect(a.value).toBeLessThanOrEqual(a.max);
    }
    expect(save.items.blank).toBe(0);
    expect(() => forge(save)).toThrow('材料不足');
  });

  it('数据 §9：强化失败累积保底点，攒满必成，且失败不掉级', () => {
    const save = newGame(8, tables);
    save.items.blank = 1;
    save.items.lingshi = 1_000_000;
    const weapon = forge(save);
    let fails = 0;
    while (weapon.plus < protoConfig.enhance.maxLevel) {
      const before = weapon.plus;
      const result = enhance(save, weapon.id, tables);
      expect(weapon.plus).toBeGreaterThanOrEqual(before);
      fails = result.success ? 0 : fails + 1;
      expect(fails).toBeLessThan(tables.pity.enhance.pityPoints);
    }
    expect(() => enhance(save, weapon.id, tables)).toThrow('已强化到顶');
  });

  it('神兽之灵攒够才能兑换，每只只能兑换一次，神兽为神品', () => {
    const save = newGame(10, tables);
    const beast = protoConfig.beasts[0];
    expect(() => redeemBeast(save, beast.id, tables)).toThrow('神兽之灵不足');
    save.items.essence = beast.cost;
    const pet = redeemBeast(save, beast.id, tables);
    expect(pet.name).toBe(beast.name);
    expect(pet.quality).toBe('shen');
    expect(save.items.essence).toBe(0);
    save.items.essence = 999;
    expect(() => redeemBeast(save, beast.id, tables)).toThrow('已拥有');
  });

  it('出战队伍有上限，且至少保留一只', () => {
    const save = newGame(12, tables);
    for (const id of [...save.team]) toggleTeam(save, id);
    expect(save.team).toHaveLength(1);
    save.items.essence = 10_000;
    for (const beast of protoConfig.beasts)
      toggleTeam(save, redeemBeast(save, beast.id, tables).id);
    expect(save.team).toHaveLength(protoConfig.teamSize);
  });
});
