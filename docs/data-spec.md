# 《万灵录》数据表设计与初版数据 v0.1

Nov 30, 2026 · @Zoopen

本文定义 M1 所需的全部数据表结构和初版数值。所有数值都是占位，必须通过自动对战模拟（任务 T9）调整；调数值只改 JSON，不改代码。

## 1. 约定

- 位置：`packages/data/tables/*.json`，一张表一个文件；schema 用 zod 定义在 `packages/data/src/schemas`。
- ID：英文小写加下划线，匹配 `^[a-z][a-z0-9_]*$`，永不复用、不改名；名称字段为中文（M1 不做多语言）。
- 倍率一律是千分数整数（1250 表示 ×1.25），不允许小数倍率。
- `pnpm data:validate` 校验：ID 唯一、引用存在、数值在范围内（见第 10 节）。

## 2. Schema

```ts
interface Species {
  id: string; name: string; element: Element; role: string;
  base: Stats;       // 1 级基础值，字段同战斗规格书的 Stats
  growthX10: Stats;  // 每级成长 ×10 的整数
  skills: string[];  // 默认技能，第一个必须是 basic_attack
  ai: string;        // AI 档案 id；玩家方单位用 'manual' 或 'auto'
  isBoss?: boolean;
}
interface Skill {
  id: string; name: string; element: Element;
  kind: 'attack' | 'heal' | 'support';
  damageType?: 'physical' | 'magic';
  range?: 'melee' | 'ranged';
  target: 'enemySingle' | 'enemyAll' | 'allySingle' | 'allyAll' | 'self' | 'allyLowestHp';
  powerPermille: number; mpCost: number; cooldown: number;
  effects: SkillEffect[];
}
type SkillEffect =
  | { type: 'status'; status: string; chancePermille: number; duration: number; stacks?: number }
  | { type: 'shield'; pctPermille: number; duration: number }
  | { type: 'statMod'; stat: keyof Stats; modPermille: number; duration: number };
interface StatusDef { id: string; kind: 'control' | 'buff' | 'debuff' | 'dot' | 'protect'; durationUnit: 'rounds' | 'actions'; maxStacks: number; dotRatioPermille?: number }
type AiTarget = 'lowestHpPct' | 'frontFirst' | 'random';
interface AiPriority {
  skill: string | { select: 'firstHeal' | 'strongestAttack' };
  allyHpBelowPermille?: number; // 有存活友方的生命比例严格低于此值时才使用
  target: AiTarget;
}
interface AiProfile { id: string; priorities: AiPriority[]; fallbackTarget: AiTarget }
interface Formation { id: string; name: string; dealtPermille: { front: number; back: number }; takenPermille: { front: number; back: number }; spdModPermille: number }
interface Stage { id: string; name: string; enemies: { species: string; level: number; slot: 0 | 1 | 2 | 3 | 4 }[]; expPerEnemy: number }
```

**成长公式**：`stat(level) = floor((base × 10 + growthX10 × (level - 1)) × qualityPermille / 10000)`。品质系数：凡 900、灵 1000、仙 1100、神 1200（`quality.json`）。示例：九尾狐灵品，5 级生命 126、10 级生命 171，5 级物攻 27。

## 3. 物种与成长

每格为“1 级基础值 / 每级成长×10”。M1 只开放游历者、九尾狐、玄龟、鹿蜀、毕方、狰；其余灵兽先录入属性，技能在 M2 规格中补充。

| id | 名称 | 五行 | 定位 | 生命 | 灵力 | 物攻 | 法攻 | 物防 | 法防 | 速度 | 暴击 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| hero\_wayfarer | 游历者 | 无 | 主角 | 120/120 | 40/30 | 20/22 | 10/12 | 10/13 | 8/10 | 60/8 | 6/0 |
| jiuweihu | 九尾狐 | 火 | 单体物攻 | 90/90 | 30/20 | 18/24 | 8/8 | 8/10 | 8/8 | 60/8 | 8/0 |
| xuangui | 玄龟 | 水 | 坦克 | 130/130 | 30/20 | 10/12 | 14/16 | 14/18 | 14/16 | 30/4 | 3/0 |
| lushu | 鹿蜀 | 木 | 治疗辅助 | 85/80 | 50/35 | 8/8 | 18/22 | 7/9 | 10/12 | 70/10 | 3/0 |
| bifang | 毕方 | 火 | 范围法攻 | 80/75 | 55/40 | 8/8 | 20/24 | 6/8 | 9/10 | 65/9 | 5/0 |
| zheng | 狰 | 金 | 控制物攻 | 95/90 | 35/25 | 17/22 | 9/10 | 9/11 | 8/9 | 58/8 | 10/0 |
| manman | 蛮蛮 | 金 | 联动 | 70/65 | 40/30 | 15/20 | 10/10 | 6/7 | 7/8 | 85/12 | 6/0 |
| dangkang | 当康 | 土 | 防御辅助 | 120/120 | 40/30 | 12/14 | 12/14 | 12/15 | 12/14 | 35/5 | 3/0 |
| dijiang | 帝江 | 土 | 增益 | 100/90 | 55/40 | 8/8 | 16/20 | 9/11 | 12/14 | 55/8 | 4/0 |
| jingwei | 精卫 | 水 | 持续输出 | 75/70 | 45/32 | 12/14 | 17/21 | 6/8 | 8/10 | 75/11 | 5/0 |
| qingya\_ling | 青芽灵 | 木 | 敌·小怪 | 45/45 | 0/0 | 10/12 | 6/6 | 5/8 | 5/6 | 45/6 | 3/0 |
| chisan\_gu | 赤伞菇 | 木 | 敌·治疗 | 50/50 | 20/20 | 8/10 | 12/14 | 5/8 | 8/10 | 40/5 | 3/0 |
| cangyan\_wolf\_king | 苍岩狼王 | 土 | 敌·首领 | 135/135 | 20/20 | 14/14 | 10/10 | 14/16 | 10/12 | 55/6 | 8/0 |

默认技能（第一个必须是 basic\_attack）：

| 物种 | 技能 | AI |
| --- | --- | --- |
| hero\_wayfarer | basic\_attack、dew\_spell | manual |
| jiuweihu | basic\_attack、flame\_claw | manual |
| xuangui | basic\_attack、water\_bullet、shell\_guard | manual |
| lushu | basic\_attack、lu\_song | manual |
| bifang | basic\_attack、bifang\_flame | manual |
| zheng | basic\_attack、zheng\_knock | manual |
| qingya\_ling | basic\_attack | basic |
| chisan\_gu | basic\_attack、leaf\_umbrella | basic |
| cangyan\_wolf\_king | basic\_attack、bite | boss\_wolf |

M1 的 AI 档案配置在 `ai_profiles.json`。basic 在有存活友方受伤时优先使用已学的甘露飞伞，其余情况优先普攻前排。boss_wolf 优先对前排使用扑咬，无法施放时普攻前排。这两个初版顺序暂用于验收，后续可在表内调整。auto 按战斗 §9 的 400‰ 治疗阈值决策，单体可选目标优先最低生命比例。

## 4. 等级经验

M1 等级上限 20。升级所需经验按 `100 × 等级^1.8` 取整预先算好，运行时直接查表，不做幂运算（跨环境浮点可能有细微差异）。

```csv
level,expToNext
1,100
2,348
3,722
4,1212
5,1811
6,2515
7,3320
8,4222
9,5219
10,6309
11,7490
12,8760
13,10118
14,11561
15,13090
16,14703
17,16398
18,18175
19,20033
20,21971
```

## 5. 技能（M1）

| id | 名称 | 五行 | 类型 | 范围·目标 | 威力‰ | 灵力 | 冷却 | 附加效果 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| basic\_attack | 普攻 | 无 | 物理 | 近战·敌单体 | 1000 | 0 | 0 | 无 |
| flame\_claw | 焰爪 | 火 | 物理 | 近战·敌单体 | 1250 | 4 | 0 | 无 |
| water\_bullet | 碧水弹 | 水 | 法术 | 远程·敌单体 | 1200 | 5 | 0 | 无 |
| shell\_guard | 玄壳 | 水 | 辅助 | 自身 | 0 | 6 | 3 | 护盾 最大生命 200‰，3 回合 |
| lu\_song | 鹿蜀谣 | 木 | 治疗 | 我方全体 | 500 | 8 | 2 | 速度 +100‰，2 回合 |
| bifang\_flame | 毕方火 | 火 | 法术 | 远程·敌全体 | 700 | 9 | 2 | 灼烧 1 层，3 回合，概率 1000‰ |
| zheng\_knock | 击石 | 金 | 物理 | 近战·敌单体 | 1000 | 6 | 3 | 眩晕 概率 350‰，1 次行动 |
| dew\_spell | 甘露术 | 木 | 治疗 | 我方生命最低者 | 3000 | 8 | 2 | 无 |
| bite | 扑咬 | 无 | 物理 | 近战·敌单体 | 2400 | 0 | 3 | 无 |
| leaf\_umbrella | 甘露飞伞 | 木 | 治疗 | 我方生命最低者 | 400 | 4 | 2 | 无 |

灼烧的攻击快照取施法技能对应的攻击属性（法术技能取法攻）。

## 6. 状态（M1）

| id | 类型 | 持续单位 | 最大层数 | 持续伤害系数 |
| --- | --- | --- | --- | --- |
| stun | 控制 | 行动次数 | 1 | 无 |
| tenacity | 保护 | 回合 | 1 | 无 |
| shield | 增益 | 回合 | 1 | 无 |
| burn | 持续伤害 | 回合 | 5 | 250‰ |
| spd\_up | 增益 | 回合 | 1 | 无 |

## 7. 阵型（M1）

| id | 名称 | 输出‰ 前/后 | 承伤‰ 前/后 | 全队速度修正‰ |
| --- | --- | --- | --- | --- |
| balance | 平衡阵 | 1000/1000 | 1000/1000 | 0 |
| spear | 锋矢阵 | 1100/1000 | 1000/1050 | 0 |
| crane | 鹤翼阵 | 1000/1000 | 1050/1050 | +50 |
| turtle | 龟甲阵 | 1000/1000 | 870/1000 | -50 |

## 8. 关卡（M1）

初始队伍：游历者 1 级 + 九尾狐 1 级（灵品）。首通 1-3 后解锁玄龟。

M1 按 `stages.json` 的排列顺序闯关。进入下一关或再战时，双方都按该关配置恢复初始状态。首通奖励读自 `campaign.json` 的 `firstClearUnlocks`，在当前页面内重复通关只解锁一次。

| id | 名称 | 敌人（物种 等级 槽位） | 每敌经验 |
| --- | --- | --- | --- |
| 1-1 | 青竹小径 | qingya\_ling 1 级 槽 0；qingya\_ling 1 级 槽 1 | 14 |
| 1-2 | 松风石桥 | chisan\_gu 2 级 槽 0；qingya\_ling 2 级 槽 1；qingya\_ling 2 级 槽 3 | 18 |
| 1-3 | 苍岩古祠（首领） | cangyan\_wolf\_king 4 级 槽 0；qingya\_ling 1 级 槽 3 | 26 |

M1.5（决策 D3）调整：苍岩狼王改为可预判的蓄力首领，4 级实战生命 175、物攻 18，扑咬威力 2400、冷却 3，普攻较弱。甘露术威力提高到 3000，游历者 1 级可回复 30 点。1-3 的护卫减为一只 1 级青芽灵。目标与聪明玩家策略见 [M1 任务清单 M1.5 节](m1-tasks.md)。

## 9. 保底配置

来自游戏设计文档和参考原型，M2 的成长系统使用，先录入配置文件 `pity.json`。

```json
{
  "capture": { "baseChancePermille": 300, "failBonusPermille": 50 },
  "wash": { "mutantChancePermille": 100, "pityCount": 10, "starterPityCount": 5 },
  "enhance": { "pityPoints": 10 },
  "charmReforge": { "chancePermille": 250, "pityCount": 5 }
}
```

## 10. 校验规则

- 每个物种 `skills[0]` 必须是 `basic_attack`。
- attack 类技能必须有 damageType 与 range；heal 类技能的目标只能是友方。
- 所有千分数在 0 到 3000 之间；成长值、基础值为非负整数。
- 关卡槽位不重复，敌人数 1 到 5，等级不超过等级上限。
- 所有引用（技能、状态、物种、AI 档案、阵型）必须存在。
