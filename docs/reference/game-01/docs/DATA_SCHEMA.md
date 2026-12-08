# 数据契约与引擎边界

依赖方向为 `ui → core → data`。浏览器入口是 `src/main.ts`；数据表使用纯 TypeScript，可以序列化为 JSON。养成、掉落与战斗共用一份实例状态。核心不依赖浏览器或计时器。

## 配置与存档接口

下列类型与 `src/core/types.ts`、`src/data/{pets,books,charms}.ts` 的字段一致。目录键是稳定 ID，改名只改玩家持有灵宠的显示名。

```ts
interface PetSpecies {
  name: string; role: '物攻' | '法攻' | '群法'
  trait: string; desc: string; growth: number; base: number
}
interface Book {
  name: string; desc: string; requirement?: 'physical' | 'magic'
  chance?: number; chancePoints?: number; multiplier?: number
  scale?: number; share?: number; incoming?: number
}
interface CharmDefinition { name: string; pair: [BookId, BookId] }
interface WashResult { mut: boolean; apt: number; vit: number }
interface PetState extends WashResult {
  name: string; slots: (BookId | null)[]; dry: number
  starter: boolean; preview: WashResult | null
}
interface CharmState { id: number; owner: string | null; skills: BookId[]; rolls: number }
interface SaveData {
  version: 2; clears: number; dan: number; spirits: number
  stones: number; washes: number; active: string; pets: Record<string, PetState>
  bag: Record<BookId, number>; forms: Record<string, boolean>; charms: CharmState[]
  speed: 1 | 2; auto: boolean; sound?: boolean
}
```

| 字段 | 含义与约束 |
| --- | --- |
| `base / growth`、`apt / vit` | 物种的基础攻击、每级攻击成长；个体的输出资质、体力资质，满资质为 100。 |
| `BookId`、`requirement` | `keyof typeof BOOK`，共 10 个稳定键。未指定攻击类别的兽诀可供全体灵宠使用。 |
| `chance / chancePoints` | 前者用 0～1 表示概率；后者为增加的暴击百分点。其余数值依次表示倍率、追加攻击威力、回复或反伤比例、最终承伤系数。 |
| `dry / starter / preview` | 当前连续未出变异次数、初契狐保底资格、已付丹且待决定的结果。读取预览不会再次扣丹。 |
| `slots / bag` | 两个永久书格，空位为 null；背包仅统计未装备的书。拆换前后背包与所有书格总量守恒。 |
| `id / owner / skills / rolls` | 护符按掉落关卡的零基索引标识，2、5、8 分别对应三枚首通符。owner 为灵宠 ID 或 null；持有 1～2 技，重铸次数跟随护符。 |
| `clears / active / pets` | 顺序首通数，也是下一未通关索引；默认出战物种；只含已拥有的灵宠。 |
| `dan / spirits / stones / washes` | 丹、灵、石的余额；已消耗丹数。每洗的永久气血由累计数派生。 |
| `forms` | 普通及神兽以物种 ID 为键，变异加 Mut 后缀。由已收录集合重新计算全队加成。 |
| `speed / auto / sound` | 偏好跟随存档。旧档可缺省音效。战斗中的临时血蓝、播放位置和行动队列不存盘。 |

## 存储与迁移

键为 `shanhai-lingqi-offline-v1`。适配器从存储读取字符串，调用 `deserialize`，再用 `createGame(state)` 创建旅程。变更后调用 `serialize` 写回。v2 直接读取，v1 根据已通关卡补发书、符和石，历史洗丹按可确认下限补计，随即写回 v2。

浏览器按来源隔离存储。从原先双击的 HTML 切换到 Vite 时，如需转移进度，在**原游戏页面**的开发者工具存储面板复制上述键的完整 JSON 值，在**新页面**同一键下粘贴并刷新；目标已有进度时先另存其值。已存在于同一来源的存档会自动读取。

## 迁移 Cocos Creator 或 Unity

`battleEngine.ts` 接收指令，`beginRound` 生成有序的 hit、heal、cast、mana 事件。每个事件带来源；命中与治疗带目标和数值。表现层在命中帧调用 `applyEvent`，回合结束调用 `finishRound` 判断胜负。蚌壳弹射可按目标依次提交，同一目标只提交一次。结算胜利后调用 `grant` 领取首通或重游奖励。

Cocos 可直接复用数据和核心 TS，用节点、Tween 和平台存储替换 `src/ui/`。Unity 可读取相同的 JSON 字段，按相同顺序实现 C# 事件消费者和规则；以固定随机序列对照回合事件、结算与存档快照。

## 命中事件的表现字段

「沉璧寒潭」的关卡配置带 `tideShell: true`。新战斗以 `battle.tideShell = 'closed'` 开始；命中目标上的 `shellEffect` 可为 `resist`（合甲抵挡）、`break`（法术破甲）或 `weak`（物攻击中弱点）。`applyEvent` 在破甲命中时把本场状态改为 `open`。该状态只属于当前战斗。

`hit.move` 为稳定招式类别（physical、magic、shell、reflect、counter、pursuit、boss），`label` 提供显示名。实际触发连击或法连时，同一宠物的两次出手分别携带 `combo: 'first'` 和 `combo: 'second'`，单击省略。弹射的多个目标属于同一次出手。命中表现与倍速均不参与数值结算。顶部音效开关复用 v2 的 `sound` 字段，缺省时静音。
