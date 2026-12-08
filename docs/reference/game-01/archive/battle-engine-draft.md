# 核心战斗推演引擎 · TypeScript 参考伪代码

适用范围为[四场固定教学战配置表](./teaching-battles.md)。下文代码块按顺序组成一个可运行的 TypeScript 文件。前四节可用于浏览器，第五节的验收才用到 Node 标准库。

## 1. 快照、指令与事件

一次调用只处理一轮。输入是已提交的轮初快照和一套完整草稿，输出是新的快照、按出手顺序排列的事件及结局。快照只含可复制的数据，关卡脚本也随快照传入。伤害等技能常量由引擎持有，玩家指令只携带施放者、技能和目标。

~~~ts
type Id = string;
type BattleResult = "ongoing" | "win" | "loss";
type Side = "ally" | "enemy";

const skills = {
  stab:    { aim: "foe", damage: 4 },    // 直刺
  sweep:   { aim: "allFoes", damage: 2 },
  thrust:  { aim: "foe", damage: 4 },    // 快刀突刺
  storm:   { aim: "allFoes", damage: 4 },
  spin:    { aim: "allFoes", damage: 4 },
  jab:     { aim: "foe", damage: 2 },    // 司盾使后备普攻
  flagHit: { aim: "foe", damage: 1 },
  runeHit: { aim: "foe", damage: 1 },
  seal:    { aim: "foe" },
  press:   { aim: "foeWithRage" },
  ward:    { aim: "ally" },
  cleanse: { aim: "ally" },
  guard:   { aim: "otherAlly" },
  ready:   { aim: "selfTeam" }           // 预备群盾，提交时不锁定分支
} as const;

type Skill = keyof typeof skills;
type ActualSkill = Exclude<Skill, "ready"> | "groupShield";
type Action = Readonly<{ actor: Id; skill: Skill; target?: Id }>;
type PlayerActions = Readonly<{
  foxStance?: "fast" | "slow";           // 最终所选阵位，省略表示保持轮初阵位
  actions: readonly Action[];
}>;

interface Unit {
  id: Id; side: Side; hp: number; maxHp: number; speed: number;
  rage: number | null;                  // null 表示没有怒条，0 是合法怒气
  shield: number; shieldExpireTurn: number | null;
  sealed: boolean; ward: boolean; guardedBy: Id | null;
  hasReturnBook: boolean;
  skills: Skill[];
  fallback: { skill: "jab" | "ward"; target: Id } | null;
}

interface BattleState {
  turn: number; result: BattleResult;
  units: Unit[];
  fox: { id: Id; shiftsLeft: number } | null;
  encounter: {
    target: Id; mustSurvive: Id[]; lastTurn: number;
    enemyTurns: Action[][];             // 下标 turn - 1，行内顺序不代表速度
  };
}

type RageCause = "hit" | "book" | "press" | "cost";
type RageChange = { unit: Id; before: number; after: number; cause: RageCause };
type IntentChange = {
  unit: Id; from: ActualSkill; to: ActualSkill; cause: RageCause;
};
interface Hit {
  intendedTarget: Id; actualTarget: Id; guardedBy: Id | null;
  raw: number; wardBlocked: number; shieldBlocked: number; hpLost: number;
  passiveTriggered: boolean; passiveRecipient: Id | null;
  rageGainedFromPassive: number;        // 封顶后的实际增量，可为 0
}
type UnitView = Pick<Unit, "id" | "hp" | "speed" | "rage" | "shield" |
  "shieldExpireTurn" | "sealed" | "ward" | "guardedBy">;

interface TimelineEvent {
  index: number; turn: number; actor: Id; speed: number;
  requestedSkill: Skill; plannedAtStart: ActualSkill;
  executedSkill: ActualSkill | null; target: Id | null;
  outcome: "applied" | "noSeal" | "targetDown" | "actorDown" | "sealed";
  isWasted: boolean;
  switchedToUltimate: boolean;
  switchSource: { eventIndex: number; cause: RageCause } | null;
  hits: Hit[]; rageChanges: RageChange[]; intentChanges: IntentChange[];
  after: UnitView[];                    // 本动作全部直接效果结清后的独立小快照
}
interface TurnOutput {
  nextState: BattleState; timelineEvents: TimelineEvent[]; battleResult: BattleResult;
}
export type { Unit, BattleState, Action, PlayerActions, TimelineEvent, TurnOutput };
~~~

时间轴有两个不同的观察时点。横扫这一项的 `intentChanges` 表示“司盾使现在够怒了”，司盾使自己的 `switchedToUltimate` 表示“相对轮初预计的后备招，它最终确实改放了群盾”。若中途又被压怒、被封或战斗提前结束，前者仍是有效的历史事件，后者不会误报。初始就满怒且照常开盾时，变招标记为假。第三关辅助靠回气书变招时，来源为 `book`，第二关受击变招时来源为 `hit`。

## 2. 读取快照与检查输入

下列辅助函数只读传入的数据。已经倒地的敌人可以继续出现在固定脚本里。玩家提交时必须为每个存活队员选择一条合法指令。选解封时，目标可以尚未被封。技能究竟有无效果要到行动时才知道。

~~~ts
function unitOf(s: BattleState, id: Id): Unit {
  const u = s.units.find(unit => unit.id === id);
  if (!u) throw new Error("未知单位 " + id);
  return u;
}

function actualAction(u: Unit, a: Action): { skill: ActualSkill; target?: Id } {
  if (a.skill !== "ready") return { skill: a.skill, target: a.target };
  if (u.rage === null || !u.fallback) throw new Error("预备特技缺少怒条或后备招");
  return u.rage === 3 ? { skill: "groupShield" } : { ...u.fallback };
}

function buildOrders(s: BattleState, draft: PlayerActions): Map<Id, Action> {
  const orders = new Map<Id, Action>();
  function add(a: Action, side: Side) {
    const u = unitOf(s, a.actor);
    if (u.side !== side) throw new Error("指令阵营错误");
    if (side === "enemy" && u.hp === 0) return;
    if (u.hp === 0 || orders.has(u.id) || !u.skills.includes(a.skill))
      throw new Error("倒地、重复下令或技能未开放");

    const aim = skills[a.skill].aim;
    if (aim === "allFoes" || aim === "selfTeam") {
      if (a.target !== undefined) throw new Error("群体技能无需单体目标");
    } else {
      if (a.target === undefined) throw new Error("缺少单体目标");
      const t = unitOf(s, a.target);
      const wantsAlly = aim === "ally" || aim === "otherAlly";
      if ((t.side === u.side) !== wantsAlly || (aim === "otherAlly" && t.id === u.id)
          || (aim === "foeWithRage" && t.rage === null)
          || (side === "ally" && t.hp === 0))
        throw new Error("目标不合法");
    }
    orders.set(u.id, a);
  }
  for (const a of draft.actions) add(a, "ally");
  for (const a of s.encounter.enemyTurns[s.turn - 1]) add(a, "enemy");
  if (orders.size !== s.units.filter(u => u.hp > 0).length)
    throw new Error("本轮有存活单位尚未下令");
  return orders;
}

function view(units: Unit[]): UnitView[] {
  return units.map(({id, hp, speed, rage, shield, shieldExpireTurn, sealed, ward, guardedBy}) =>
    ({ id, hp, speed, rage, shield, shieldExpireTurn, sealed, ward, guardedBy }));
}
~~~

## 3. 单回合推演

函数入口只复制一次完整输入快照。下文的写入全部落在本次调用私有的 `next`、事件及局部集合上。实时预览和提交都调用同一个函数，也都传入轮初快照。对外没有 `dryRun` 开关。

~~~ts
export function simulateTurn(state: Readonly<BattleState>, playerActions: PlayerActions): TurnOutput {
  if (state.result !== "ongoing") throw new Error("战斗已结束");
  const next: BattleState = structuredClone(state);
  const events: TimelineEvent[] = [];
  if (playerActions.foxStance !== undefined) {
    if (!next.fox) throw new Error("本场没有灵狐");
    const fox = unitOf(next, next.fox.id);
    const speed = playerActions.foxStance === "fast" ? 90 : 50;
    if (speed !== fox.speed) {
      if (fox.hp === 0 || next.fox.shiftsLeft === 0) throw new Error("不能换位");
      fox.speed = speed;
      next.fox.shiftsLeft -= 1;
    }
  }
  const pending = buildOrders(next, playerActions);
  const queue = next.units.filter(u => u.hp > 0).sort((a, b) => b.speed - a.speed);
  const initial = new Map(queue.map(u => [u.id, actualAction(u, pending.get(u.id)!).skill]));
  const latestRise = new Map<Id, { eventIndex: number; cause: RageCause }>();

  function changeRage(e: TimelineEvent, u: Unit, delta: number, cause: RageCause): number {
    if (u.hp === 0 || u.rage === null) return 0;
    const before = u.rage;
    const after = Math.max(0, Math.min(3, before + delta));
    if (before === after) return 0;
    u.rage = after;
    e.rageChanges.push({ unit: u.id, before, after, cause });
    const order = pending.get(u.id);
    if (order?.skill === "ready" && (before === 3) !== (after === 3)) {
      const fallback = u.fallback!.skill;
      e.intentChanges.push({ unit: u.id, from: before === 3 ? "groupShield" : fallback,
        to: after === 3 ? "groupShield" : fallback, cause });
      if (after === 3) latestRise.set(u.id, { eventIndex: e.index, cause });
      else latestRise.delete(u.id);
    }
    return after - before;
  }

  function damage(e: TimelineEvent, intended: Unit, raw: number, single: boolean) {
    const candidate = single && intended.guardedBy !== null
      ? unitOf(next, intended.guardedBy) : null;
    const guard = candidate && candidate.hp > 0 ? candidate : null;
    const receiver = guard ?? intended;
    if (guard) intended.guardedBy = null;
    const wardBlocked = receiver.ward ? Math.min(2, raw) : 0;
    receiver.ward = false;
    const shieldBlocked = Math.min(receiver.shield, raw - wardBlocked);
    receiver.shield -= shieldBlocked;
    if (receiver.shield === 0) receiver.shieldExpireTurn = null;
    const hpLost = Math.min(receiver.hp, raw - wardBlocked - shieldBlocked);
    receiver.hp -= hpLost;
    if (hpLost > 0) changeRage(e, receiver, 1, "hit");

    const owner = guard?.hasReturnBook
      ? next.units.find(u => u.side === guard.side && u.hp > 0 && u.rage !== null)
      : undefined;
    const fromBook = owner ? changeRage(e, owner, 2, "book") : 0;
    e.hits.push({ intendedTarget: intended.id, actualTarget: receiver.id,
      guardedBy: guard?.id ?? null, raw, wardBlocked, shieldBlocked, hpLost,
      passiveTriggered: Boolean(owner), passiveRecipient: owner?.id ?? null,
      rageGainedFromPassive: fromBook });
  }

  function execute(e: TimelineEvent, u: Unit, a: Action) {
    if (u.hp === 0 || u.sealed) {
      e.outcome = u.hp === 0 ? "actorDown" : "sealed";
      return;
    }
    const actual = actualAction(u, a);        // 在本人行动时重新读取怒气
    const t = actual.target === undefined ? null : unitOf(next, actual.target);
    e.target = t?.id ?? null;
    if (t?.hp === 0) { e.outcome = "targetDown"; e.isWasted = true; return; }
    e.executedSkill = actual.skill;
    if (actual.skill === "groupShield") {
      e.switchedToUltimate = e.plannedAtStart !== "groupShield";
      if (e.switchedToUltimate) e.switchSource = latestRise.get(u.id)!;
      changeRage(e, u, -3, "cost");
      for (const ally of next.units.filter(x => x.side === u.side && x.hp > 0)) {
        ally.shield = 3;
        ally.shieldExpireTurn = next.turn + 1;
      }
      return;
    }
    const rule = skills[actual.skill];
    if ("damage" in rule) {
      if (rule.aim === "allFoes") {
        // 锁定行动开始时全部活目标，整条群伤执行完才做胜负判定
        const targets = next.units.filter(x => x.side !== u.side && x.hp > 0);
        for (const enemy of targets) damage(e, enemy, rule.damage, false);
      } else {
        damage(e, t!, rule.damage, true);
      }
      return;
    }
    switch (actual.skill) {
      case "seal": t!.sealed = true; break;
      case "cleanse":
        if (!t!.sealed) { e.isWasted = true; e.outcome = "noSeal"; }
        t!.sealed = false;
        break;
      case "guard": t!.guardedBy = u.id; break;
      case "ward": t!.ward = true; break;
      case "press": changeRage(e, t!, -1, "press"); break;
    }
  }

  for (const u of queue) {
    const a = pending.get(u.id)!;
    pending.delete(u.id);                    // 本人花怒及行动后的涨怒不改写自身历史
    const e: TimelineEvent = { index: events.length, turn: next.turn,
      actor: u.id, speed: u.speed, requestedSkill: a.skill, plannedAtStart: initial.get(u.id)!,
      executedSkill: null, target: a.target ?? null, outcome: "applied", isWasted: false,
      switchedToUltimate: false, switchSource: null, hits: [], rageChanges: [],
      intentChanges: [], after: [] };
    execute(e, u, a);
    e.after = view(next.units);
    events.push(e);
    if (next.encounter.mustSurvive.some(id => unitOf(next, id).hp === 0)) next.result = "loss";
    else if (unitOf(next, next.encounter.target).hp === 0) next.result = "win";
    if (next.result !== "ongoing") break;
  }

  if (next.result === "ongoing") {
    for (const u of next.units) {
      u.sealed = false; u.ward = false; u.guardedBy = null;
      if (u.shieldExpireTurn !== null && u.shieldExpireTurn <= next.turn) {
        u.shield = 0;
        u.shieldExpireTurn = null;
      }
    }
    if (next.turn === next.encounter.lastTurn) next.result = "loss";
    else next.turn += 1;
  }
  return { nextState: next, timelineEvents: events, battleResult: next.result };
}
~~~

即时胜负发生在行动中时，输出停留在该行动后的快照，后排单位没有新的时间轴事件。轮初存活、轮中倒地的单位若在战斗仍继续时轮到它，会留下 `actorDown` 记录供 UI 灰显。正常轮末才移除封印、护卫、护身符和到期护盾，随后检查超时。事件里的 `after` 是动作刚结束时的状态，轮末清理以 `nextState` 为准。被全额挡下的护卫仍能触发书，怒气已满时可同时出现 `passiveTriggered: true` 和 `rageGainedFromPassive: 0`。

## 4. Web 原型接线

草稿里为每名活队员保留一条界面可见的合法选择，或等指令填齐后展示全轮精确预览。收到“横扫改为直刺”时只更新草稿，再从同一份轮初快照推演。下面两个入口都能从模块外部调用，UI 自行保存已提交状态。四场战规模下，提交时重算一次即可，不需要同步预览缓存。

~~~ts
export function previewTurn(committed: BattleState, draft: PlayerActions): TimelineEvent[] {
  return simulateTurn(committed, draft).timelineEvents;
}

export function commitTurn(committed: BattleState, draft: PlayerActions): TurnOutput {
  return simulateTurn(committed, draft);
}
~~~

界面在提交时捕获当前轮初快照和草稿，将返回的 `nextState` 一次性写入战斗状态，按同次返回的 `timelineEvents` 播放动画。轮初快照更新后，属于上一轮的提交按钮随即失效。预览结果不写回轮初状态，动画也不再扣血、扣怒或消耗换位次数。

## 5. 四组可运行验收

下列夹具逐关采用第一部分的数字。单位 ID 只用于关联来源、目标与胜负条件。用 Node 24 验证时，将本文所有 `ts` 代码块依次合并为 `battle.test.mts`，执行 `node --test battle.test.mts`。浏览器原型只需前四节。

~~~ts
import assert from "node:assert/strict";
import { test } from "node:test";

function act(actor: Id, skill: Skill, target?: Id): Action {
  return target === undefined ? { actor, skill } : { actor, skill, target };
}
function unit(id: Id, side: Side, hp: number, maxHp: number, speed: number,
              available: Skill[], rage: number | null = null): Unit {
  return { id, side, hp, maxHp, speed, skills: available, rage,
    shield: 0, shieldExpireTurn: null, sealed: false, ward: false,
    guardedBy: null, hasReturnBook: false, fallback: null };
}
function fixture(n: 1 | 2 | 3 | 4): BattleState {
  const sword = unit("sword", "ally", n < 3 ? 6 : 4, 6, 40,
    n === 1 ? ["stab"] : ["stab", "sweep"]);
  const fox = unit("fox", "ally", 7, 7, n === 1 ? 90 : 50,
    n === 1 ? ["cleanse"] : ["cleanse", "guard"]);
  fox.hasReturnBook = n >= 3;
  const support = unit("support", "ally", n < 3 ? 5 : 3, 5, 60,
    n < 3 ? ["press", "ward"] : ["press", "ward", "ready"], n < 3 ? null : 1);
  if (n >= 3) support.fallback = { skill: "ward", target: "support" };

  const s: BattleState = { turn: 1, result: "ongoing", units: [sword],
    fox: n === 2 ? null : { id: "fox", shiftsLeft: 1 },
    encounter: { target: "", mustSurvive: ["sword"], lastTurn: n === 3 ? 1 : 2,
      enemyTurns: [] } };
  const c = s.encounter;
  if (n === 1) {
    s.units.push(fox, unit("sealer", "enemy", 4, 4, 70, ["seal"]));
    c.target = "sealer";
    c.enemyTurns = [[act("sealer", "seal", "sword")], [act("sealer", "seal", "sword")]];
  } else if (n === 2) {
    const warden = unit("warden", "enemy", 9, 9, 30, ["ready", "jab"], 2);
    warden.fallback = { skill: "jab", target: "sword" };
    s.units.push(support, warden, unit("flag", "enemy", 6, 6, 20, ["flagHit"]));
    c.target = "flag";
    const row = [act("warden", "ready"), act("flag", "flagHit", "support")];
    c.enemyTurns = [row, row];
  } else if (n === 3) {
    s.units.push(support, fox, unit("blade", "enemy", 7, 7, 80, ["thrust"]),
      unit("mage", "enemy", 4, 4, 55, ["storm"]));
    c.target = "mage";
    c.mustSurvive.push("support");
    c.enemyTurns = [[act("blade", "thrust", "support"), act("mage", "storm")]];
  } else {
    s.units.push(support, fox, unit("blade", "enemy", 4, 4, 80, ["thrust", "spin"]),
      unit("sealer", "enemy", 6, 6, 70, ["seal", "runeHit"]));
    c.target = "blade";
    c.enemyTurns = [[act("blade", "thrust", "support"), act("sealer", "seal", "sword")],
      [act("blade", "spin"), act("sealer", "runeHit", "sword")]];
  }
  return s;
}

function eventOf(out: TurnOutput, actor: Id): TimelineEvent {
  const e = out.timelineEvents.find(item => item.actor === actor);
  assert.ok(e, actor + " 应有时间轴事件");
  return e;
}
function teamHP(out: TurnOutput): number[] {
  return ["sword", "support", "fox"].map(id => unitOf(out.nextState, id).hp);
}
function freezeDeep(o: object): void {
  for (const v of Object.values(o))
    if (v && typeof v === "object" && !Object.isFrozen(v)) freezeDeep(v);
  Object.freeze(o);
}

test("① 同一轮可试快慢位，首轮解封落空后还能在次轮纠正", () => {
  const s = fixture(1);
  const actions = [act("fox", "cleanse", "sword"), act("sword", "stab", "sealer")];
  const fast = simulateTurn(s, { actions });
  assert.equal(eventOf(fast, "fox").isWasted, true);
  assert.equal(eventOf(fast, "fox").outcome, "noSeal");
  assert.equal(eventOf(fast, "sword").outcome, "sealed");
  assert.equal(fast.battleResult, "ongoing");
  assert.equal(fast.nextState.turn, 2);
  assert.equal(unitOf(fast.nextState, "sword").sealed, false);
  const slow = simulateTurn(s, { foxStance: "slow", actions });
  assert.deepEqual(slow.timelineEvents.map(e => e.actor), ["sealer", "fox", "sword"]);
  assert.equal(eventOf(slow, "fox").isWasted, false);
  assert.equal(slow.battleResult, "win");
  assert.equal(slow.nextState.fox?.shiftsLeft, 0);
  assert.equal(s.fox?.shiftsLeft, 1);
  assert.equal(simulateTurn(fast.nextState, { foxStance: "slow", actions }).battleResult, "win");
  assert.equal(simulateTurn(fast.nextState, { actions }).battleResult, "loss");
});

test("② 冻结同一轮初快照，三种草稿只在横扫喂满怒时改招", () => {
  const s = fixture(2);
  const original = structuredClone(s);
  freezeDeep(s);
  const cases = [
    { attack: act("sword", "stab", "flag"), aid: act("support", "ward", "sword"),
      expected: "jab", flagHP: 0 },
    { attack: act("sword", "sweep"), aid: act("support", "ward", "sword"),
      expected: "groupShield", flagHP: 3 },
    { attack: act("sword", "sweep"), aid: act("support", "press", "warden"),
      expected: "jab", flagHP: 0 }
  ] as const;
  for (const c of cases) {
    const draft = { actions: [c.aid, c.attack] };
    freezeDeep(draft);
    const predicted = simulateTurn(s, draft);
    const submitted = commitTurn(s, draft);
    assert.deepEqual(submitted, predicted);       // 状态、事件、结局逐项相等
    assert.deepEqual(previewTurn(s, draft), submitted.timelineEvents);
    const w = eventOf(submitted, "warden");
    const hit = eventOf(submitted, "sword");
    const fed = c.expected === "groupShield";
    assert.equal(w.plannedAtStart, "jab");
    assert.equal(w.executedSkill, c.expected);
    assert.equal(w.switchedToUltimate, fed);
    assert.deepEqual(w.switchSource, fed ? { eventIndex: hit.index, cause: "hit" } : null);
    assert.deepEqual(hit.intentChanges, fed ? [
      { unit: "warden", from: "jab", to: "groupShield", cause: "hit" }] : []);
    if (c.aid.skill === "press") {
      assert.deepEqual(eventOf(submitted, "support").rageChanges,
        [{ unit: "warden", before: 2, after: 1, cause: "press" }]);
      assert.deepEqual(hit.rageChanges, [{ unit: "warden", before: 1, after: 2, cause: "hit" }]);
    }
    const finish = simulateTurn(submitted.nextState, {
      actions: [act("support", "press", "warden"), act("sword", "stab", "flag")] });
    assert.equal(unitOf(finish.nextState, "flag").hp, c.flagHP);
    assert.equal(finish.battleResult, fed ? "loss" : "win");
    if (fed) {
      assert.equal(eventOf(finish, "sword").hits[0].shieldBlocked, 3);
      const expired = unitOf(finish.nextState, "warden");
      assert.deepEqual([expired.shield, expired.shieldExpireTurn], [0, null]);
      // 派生边界：只把次轮司盾使设为满怒，验证重施 3 点盾并刷新到期轮。
      const full = structuredClone(submitted.nextState);
      unitOf(full, "warden").rage = 3;
      const renewed = simulateTurn(full, { actions: [
        act("support", "ward", "sword"), act("sword", "stab", "warden")] });
      const flag = unitOf(renewed.nextState, "flag");
      assert.deepEqual([flag.shield, flag.shieldExpireTurn], [3, 3]);
      assert.equal(eventOf(renewed, "warden").switchedToUltimate, false);
    }
  }
  assert.deepEqual(s, original);
});

test("③ 代受、回气、群盾、群伤、斩首在同一轮内完成", () => {
  const out = simulateTurn(fixture(3), { foxStance: "fast", actions: [
    act("fox", "guard", "support"), act("support", "ready"), act("sword", "stab", "mage")] });
  assert.equal(out.battleResult, "win");
  assert.deepEqual(out.timelineEvents.map(e => e.actor), ["fox", "blade", "support", "mage", "sword"]);
  const blade = eventOf(out, "blade");
  const h = blade.hits[0];
  assert.deepEqual([h.intendedTarget, h.actualTarget, h.guardedBy, h.hpLost],
    ["support", "fox", "fox", 4]);
  assert.deepEqual([h.passiveTriggered, h.passiveRecipient, h.rageGainedFromPassive],
    [true, "support", 2]);
  assert.deepEqual(eventOf(out, "support").switchSource, { eventIndex: blade.index, cause: "book" });
  assert.equal(eventOf(out, "support").executedSkill, "groupShield");
  assert.deepEqual(eventOf(out, "mage").hits.map(h => [h.shieldBlocked, h.hpLost]),
    [[3, 1], [3, 1], [3, 1]]);
  assert.deepEqual(teamHP(out), [3, 2, 2]);
  assert.equal(unitOf(out.nextState, "support").rage, 1);
  assert.equal(unitOf(out.nextState, "blade").hp, 7); // 斩首胜，快刀仍在场
  // 派生边界：替伤被全额抵消、书的受益人已满怒，仍应记录一次成功护卫。
  const full = fixture(3);
  const fox = unitOf(full, "fox");
  fox.ward = true;
  fox.shield = 3;
  fox.shieldExpireTurn = 1;
  unitOf(full, "support").rage = 3;
  const capped = simulateTurn(full, { foxStance: "fast", actions: [
    act("fox", "guard", "support"), act("support", "ready"), act("sword", "stab", "mage")] });
  const protectedHit = eventOf(capped, "blade").hits[0];
  assert.deepEqual([protectedHit.wardBlocked, protectedHit.shieldBlocked, protectedHit.hpLost,
    protectedHit.passiveTriggered, protectedHit.rageGainedFromPassive], [2, 2, 0, true, 0]);
  assert.equal(eventOf(capped, "support").switchedToUltimate, false);
});

test("④ 同一初始局面支持首轮斩首和跨轮持盾全员胜", () => {
  const s = fixture(4);
  const strike = act("sword", "stab", "blade");
  const ready = act("support", "ready");
  const slow = simulateTurn(s, { actions: [act("fox", "cleanse", "sword"), ready, strike] });
  assert.equal(slow.battleResult, "win");
  assert.equal(slow.nextState.turn, 1);
  assert.equal(eventOf(slow, "support").outcome, "actorDown");
  assert.deepEqual(teamHP(slow), [4, 0, 7]);
  const hold = simulateTurn(s, { foxStance: "fast", actions: [
    act("fox", "guard", "support"), ready, strike] });
  assert.equal(hold.battleResult, "ongoing");
  assert.equal(hold.nextState.turn, 2);
  assert.equal(eventOf(hold, "sword").outcome, "sealed");
  for (const id of ["sword", "support", "fox"]) {
    const u = unitOf(hold.nextState, id);
    assert.deepEqual([u.shield, u.shieldExpireTurn], [3, 2]);
  }
  const finish = simulateTurn(hold.nextState, { actions: [
    act("fox", "guard", "support"), act("support", "ward", "support"), strike] });
  assert.equal(finish.battleResult, "win");
  assert.equal(finish.nextState.turn, 2);
  assert.deepEqual(teamHP(finish), [2, 2, 2]);
  assert.deepEqual(eventOf(finish, "blade").hits.map(h => [h.guardedBy, h.shieldBlocked]),
    [[null, 3], [null, 3], [null, 3]]);
  assert.equal(unitOf(finish.nextState, "support").rage, 1);
});
~~~

在文档所在目录运行以下命令可直接复验。这只会在临时目录生成测试文件。

~~~sh
battle_test_dir=$(mktemp -d)
awk '/^~~~ts$/{emit=1;next} /^~~~$/{emit=0;next} emit' '核心战斗推演引擎.md' > "$battle_test_dir/battle.test.mts"
node --test "$battle_test_dir/battle.test.mts"
~~~
