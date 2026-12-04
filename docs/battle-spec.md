# 《万灵录》战斗系统规格书 v0.1

Nov 30, 2026 · @Zoopen

本规格定义回合制战斗核心的全部规则，实现者（工程师或 AI agent）无需自行做设计判断；规则变更必须先改本文，再改代码和测试。

## 1. 范围与原则

M1 实现：最多 5v5、五行、速度、阵型、技能、状态、AI、自动战斗、事件日志。不含：联机、召唤、道具、逃跑、被动技能（留到 M2）。

1. **确定性**：战斗核心是纯函数，同样的（初始状态、指令、随机种子）必须得到同样的事件日志。
2. **必中**：不设命中与闪避，只有暴击带随机性，减少“运气定胜负”。
3. **整数运算**：倍率一律用千分数整数（1250 表示 ×1.25），每步整数向下取整，杜绝浮点误差。
4. **注入随机数**：核心代码禁用 Math.random 与时间函数，所有随机来自传入的 rng.next()（返回 0 到 1 之间、不含 1 的数）。

## 2. 数据结构

槽位 0–2 为前排，3–4 为后排；单位死亡后槽位留空，不补位。

```ts
type Element = 'metal' | 'wood' | 'water' | 'fire' | 'earth' | 'none';
type Side = 'player' | 'enemy';
interface Stats { maxHp: number; maxMp: number; atk: number; matk: number; def: number; mdef: number; spd: number; crit: number } // crit 为百分点
interface StatusInstance { id: string; stacks: number; remaining: number; value: number; sourceId: string; snapshotAtk?: number }
interface Unit {
  id: string; side: Side; slot: 0 | 1 | 2 | 3 | 4; level: number; element: Element;
  stats: Stats; hp: number; mp: number; skills: string[];
  statuses: StatusInstance[]; cooldowns: Record<string, number>;
  ai: string; // 'manual' 表示由玩家下指令
  defending: boolean; alive: boolean;
}
type Command =
  | { type: 'attack'; actorId: string; targetId: string }   // 等同使用 basic_attack
  | { type: 'skill'; actorId: string; skillId: string; targetId?: string }
  | { type: 'defend'; actorId: string };
```

核心 API：`createBattle(setup, seed)` 返回初始状态；`resolveRound(state, commands)` 返回 `{ state, events }`，不修改传入的 state。

## 3. 回合流程

1. 回合开始：回合数加 1，发出 RoundStart。
2. 指令：每个存活的手动单位提交一条指令；AI 单位由 AI 模块生成。
3. 按第 4 节确定行动顺序。
4. 依序结算每个单位的行动：已死亡则跳过；被眩晕则跳过并消耗 1 层眩晕。
5. 每次行动后检查胜负，一方全灭立即结束。
6. 回合结束，依次执行：持续伤害（灼烧）；状态持续回合减 1，减到 0 则移除；技能冷却减 1（最低 0）；每个存活单位回复灵力 max(1, floor(maxMp × 50 / 1000))；检查胜负；检查回合上限。

## 4. 行动顺序

- 有效速度 = min(floor(spd × (1000 + Σ速度修正‰) / 1000), 250)，修正来自阵型与状态。
- 回合开始时，为每个存活单位各抽一次随机数作为“同速决胜值”，抽取顺序：我方槽位 0 到 4，再敌方槽位 0 到 4。
- 按有效速度降序排列，同速按决胜值降序。排序在回合开始时确定，回合内的速度变化从下回合生效。

## 5. 目标规则

- 目标类型：enemySingle、enemyAll、allySingle、allyAll、self、allyLowestHp。
- **allyLowestHp**：选存活友方中生命比例（hp / maxHp）最低者，同比例取槽位小者。按比例而非点数，避免满血的低上限单位抢走治疗。
- **前排保护**：近战单体攻击在对方前排有存活单位时，只能选前排目标；远程和群体技能不受限制。
- **重定向**：行动时目标已死亡，改为合法目标中槽位最小的存活单位；没有合法目标则行动作废，发出 ActionFizzled。
- 群体技能按槽位 0 到 4 的顺序依次结算每个目标。
- **防御指令**：到自己下一次行动前，受到的伤害 ×0.5；并立即回复 floor(maxMp × 100 / 1000) 点灵力。

## 6. 伤害与治疗公式

“有效攻击”和“有效防御”指基础属性叠加状态修正后的值：floor(属性 × (1000 + Σ修正‰) / 1000)，最低为 1。

```
v = 有效攻击(物理用 atk，法术用 matk) × 1000
以下每步：v = floor(v × m / 1000)，m 为千分数整数，顺序不可调换
 1. 技能威力   m = skill.power
 2. 防御减伤   v = floor(v × 100 / (100 + 有效防御))（物理用 def，法术用 mdef）
 3. 五行       m = 1250（克制）| 800（被克）| 1000
 4. 等级差     m = clamp(1000 + 20 × (攻方等级 - 守方等级), 850, 1150)
 5. 暴击       m = 1500（暴击）| 1000
 6. 浮动       m = 950 + floor(rng.next() × 101)
 7. 阵型输出   m = 攻方所在排的 dealtPermille
 8. 阵型承伤   m = 守方所在排的 takenPermille
 9. 增减伤     m = clamp(1000 + Σ攻方增伤 - Σ守方减伤, 200, 3000)
10. 防御指令   m = 500（守方防御中）| 1000
伤害 = max(1, floor(v / 1000))
```

- **五行**：金克木、木克土、土克水、水克火、火克金。按技能的五行对目标的五行判断；技能或目标为 none 时恒为 1000。
- **暴击**：概率（百分点）= clamp(crit + Σ暴击加成, 0, 75)。每次伤害结算固定先抽暴击随机数、再抽浮动随机数，共 2 次，与具体数值无关。暴击条件：rng.next() × 100 小于暴击概率。
- **治疗**：floor(施法者有效 matk × power / 1000)，不暴击、不浮动，不超过 maxHp，不能复活。
- **护盾**先于生命吸收伤害，事件记录吸收量。
- **持续伤害**（灼烧）：floor(snapshotAtk × ratio / 1000) × 层数，无视防御，不暴击，不浮动，可被护盾吸收。
- 生命降到 0：死亡，清空全部状态，不再行动。

## 7. 状态

| 状态 | 类型 | 效果 | 持续 | 叠加规则 |
| --- | --- | --- | --- | --- |
| stun 眩晕 | 控制 | 跳过下一次行动 | 1 次行动（按次消耗，不按回合） | 已眩晕时再次命中无效果 |
| tenacity 韧性 | 保护 | 免疫所有控制 | 2 回合（获得当回合起，到下一回合结束） | 跳过眩晕行动时自动获得，保证被控后下一回合必能行动；免疫生效时发出 StatusResisted |
| shield 护盾 | 增益 | 吸收伤害，数值 = floor(maxHp × pct / 1000) | N 回合 | 再次施加：数值相加（总值不超过 maxHp），持续取较大者 |
| burn 灼烧 | 持续伤害 | 回合结束造成持续伤害 | 3 回合 | 每次施加 +1 层（最多 5 层），刷新持续，快照取最新施法者对应攻击属性的有效值（法术技能取法攻） |
| spd\_up 等属性修正 | 增益/减益 | 对应属性 ±‰ | N 回合 | 同 id 不叠加，刷新持续，数值取绝对值较大者（效果更强者） |

**持续回合的算法**：施加当回合算第 1 回合，回合结束时减 1，减到 0 移除。例如第 2 回合施加“3 回合”，作用于第 2、3、4 回合。

**控制命中**：带概率的效果固定抽 1 次随机数，rng.next() × 1000 小于 chancePermille 则命中；目标处于韧性时改为发出 StatusResisted。

## 8. 技能与冷却

- 释放条件：灵力不小于消耗，且冷却为 0。
- 释放后冷却 = cd，每回合结束减 1；cd 为 2 表示每 2 回合可用一次。
- 附加效果的随机数：每个带概率的效果固定抽 1 次（概率为 1000 也抽），按目标槽位顺序、效果在技能数据中的顺序抽取。
- 指令在结算时不合法（灵力不足等）：降级为普攻，目标按重定向规则，发出 CommandFallback。

## 9. AI

- 单位的 ai 指向 AI 档案：一个技能优先级列表，每项含使用条件与目标策略；取第一个可用项，都不可用则普攻。
- 目标策略：lowestHpPct（生命比例最低，同值取槽位小者）、frontFirst、random（使用 rng）。
- **自动战斗**：我方使用 auto 档案。有友方生命低于 40% 且有治疗技能时治疗；否则使用威力最高的可用技能；否则普攻生命比例最低的目标。
- AI 只使用战场上的公开信息，不预知随机数。

指令阶段统一读取回合开始时的战场。先采用已提交的指令，其余 AI 依我方槽位、敌方槽位升序决策，最后按 §4 抽取同速决胜值。`resolveRound(state, commands, { autoBattle: true })` 让本回合未下指令的我方单位使用 auto。省略该选项时使用单位自身的 ai，存活的 manual 单位必须下指令。按种子复算时，每回合使用当时提交的指令和自动战斗开关。

目标策略只在 §5 允许选择的单体目标中生效。frontFirst 取合法槽位最小者，random 对按槽位升序的合法目标抽取一次，即使只有一个候选也抽取。自身、全体和 allyLowestHp 由技能确定目标，不消耗选目标随机数。auto 按技能栏顺序选择第一个可用治疗技能。未触发治疗或治疗不可用时，比较已习得的可用主动攻击技能的威力，同威力取技能栏靠前者，最后回退到普攻。

## 10. 战斗结束

- 一方全灭，另一方胜；双方同时全灭，平局。
- 回合上限 30：平局，视同失败，不发胜利奖励。
- 结束后发出 BattleEnd，不再接受指令。

第 30 回合仍先检查全灭，再检查上限。行动中全灭时立即结束，保留当时的冷却和状态。回合末的灼烧统一结算后判定胜负。重复调用已结束的战斗返回原状态和空事件列表。

## 11. 事件日志

客户端只消费事件来播放表现，永远不自行计算战斗结果。

```ts
type BattleEvent =
  | { t: 'RoundStart'; round: number; order: string[] }
  | { t: 'ActionStart'; actorId: string; cmd: Command }
  | { t: 'ActionSkipped'; actorId: string; reason: 'stun' | 'dead' }
  | { t: 'ActionFizzled'; actorId: string }
  | { t: 'CommandFallback'; actorId: string }
  | { t: 'Damage'; sourceId: string; targetId: string; amount: number; absorbed: number; crit: boolean; elem: 'strong' | 'weak' | 'even'; hpAfter: number }
  | { t: 'Heal'; sourceId: string; targetId: string; amount: number; hpAfter: number }
  | { t: 'MpChange'; unitId: string; delta: number; mpAfter: number }
  | { t: 'StatusApplied'; targetId: string; status: string; stacks: number; remaining: number; sourceId: string; value: number; snapshotAtk?: number }
  | { t: 'StatusDurationChanged'; targetId: string; status: string; remaining: number }
  | { t: 'StatusResisted'; targetId: string; status: string }
  | { t: 'StatusExpired'; targetId: string; status: string }
  | { t: 'Death'; unitId: string }
  | { t: 'CooldownChange'; unitId: string; skillId: string; remaining: number }
  | { t: 'RoundEnd'; round: number; rngState: number }
  | { t: 'BattleEnd'; result: 'player' | 'enemy' | 'draw'; round: number };
```

`replayEvents(initialState, events)` 按顺序应用一个或多个完整回合的事件，返回可继续战斗的状态。回放读取事件里的血量、灵力、状态实例和冷却结果。护盾按 Damage.absorbed 扣除，Death 清空状态。ActionStart 的实际指令决定防御标记，ActionFizzled 解除原防御，跳过行动保留原标记。

客户端按事件播放时可调用 `replayFrames(initialState, events)`。它与 `replayEvents` 使用相同的完整日志校验，按事件顺序返回每条事件生效后的画面状态。下一回合仍使用战斗核心给出的回合终态。

StatusDurationChanged 记录仍存续的状态在回合末的剩余时长，过期仍发 StatusExpired。CooldownChange 记录新建或变更的冷却，包括减至零。每个已开始的回合以 RoundEnd 保存随机数游标，若战斗结束，其后紧接唯一的 BattleEnd。载入时已达结束条件的状态可单独发出 BattleEnd。缺少 RoundEnd 的旧日志无法独立恢复完整状态，可用原种子、指令及自动开关重新结算。

## 12. 验收用例

以下用例必须写成单元测试（测试用 rng 固定返回 0.5，此时浮动为 1000）。

| # | 输入 | 期望 |
| --- | --- | --- |
| 1 | 攻 100，威力 1000，守方防 100，火克金，同级，不暴击 | 伤害 62 |
| 2 | 攻 40，威力 1200，守方防 20，无克制，暴击 | 伤害 60 |
| 3 | 攻 100，威力 1000，防 0，攻方 Lv10 对守方 Lv20 | 伤害 84（有效防御取 1，等级系数取 850‰） |
| 4 | 攻 1，守方防 1000 | 伤害 1（保底） |
| 5 | 用例 1 的条件，且守方处于防御 | 伤害 31 |
| 6 | 伤害 50，守方护盾 30 | 护盾归零，生命减 20，Damage.absorbed 为 30 |
| 7 | 浮动随机数取 0 与 0.999999 | 浮动系数分别为 950 与 1050 |
| 8 | 眩晕命中处于韧性的单位 | 无效果，发出 StatusResisted |
| 9 | cd 为 2 的技能在第 1 回合释放 | 第 2 回合不可用，第 3 回合可用 |
| 10 | 两个同速单位，决胜值随机数序列为 0.2、0.9 | 后抽到 0.9 的单位先行动 |

还需要的性质测试：

- 同种子、同指令运行两次，事件日志逐项相等。
- 任何时刻 0 ≤ hp ≤ maxHp，mp ≥ 0。
- 死亡单位不会出现在 ActionStart，也不会成为 Heal 的目标。
- 用事件日志从初始状态重放，得到与最终状态一致的结果。
- 随机数消耗次数只取决于指令与行动顺序，不取决于具体数值。

## 13. 留到 M2 的内容

逃跑、道具、召唤、沉默、嘲讽；宠物被动（玄龟蓄壳、蛮蛮联动、精卫叠石、九尾狐进化效果）；暴击伪随机；阵型数值平衡。
