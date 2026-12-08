# 《万灵录》技术架构文档 v0.1

Nov 30, 2026 · @Zoopen

默认采用 TypeScript 单仓库，战斗核心是前后端共用的纯逻辑包；以下选型是默认建议，任何一项都可以替换，但替换前必须先更新本文。

## 1. 技术选型

| 决策 | 选择 | 备选 | 理由 | 重新评估的条件 |
| --- | --- | --- | --- | --- |
| 语言 | TypeScript（strict） | GDScript、C# | 代码与配置全是文本，AI agent 能直接读写、无头运行测试；战斗核心可直接跑在 Node 服务端 | — |
| 渲染 | PixiJS + DOM 界面 | Godot、Unity | 与现有原型同样是 Web 栈，回合制 2D 对性能要求不高 | 需要复杂骨骼动画或 3D，或手机性能不足 |
| 构建 | Vite + pnpm workspaces | — | 单仓库多包，热更新快 | — |
| 测试 | Vitest + fast-check | — | 单元测试加性质测试，适合验证确定性 | — |
| 数据校验 | zod | — | schema 同时生成类型和运行时校验 | — |
| 随机数 | 自实现 mulberry32 | 第三方库 | 32 位整数运算，状态可序列化，跨环境结果一致 | — |
| 发布 | Web 先行，安卓用 Capacitor，PC 用 Tauri 或 Electron（M3 再定） | 原生客户端 | 可分享的试玩链接能最快验证口碑 | 手机 WebView 性能不达标 |

版本号以仓库中的 `package.json` 和 `.nvmrc` 为准，选最新稳定版。

## 2. 仓库结构

```
wanlinglu/
├─ AGENTS.md                # AI agent 每次开工先读
├─ docs/                    # 从 Claude Docs 导出的 Markdown，是事实来源
│  ├─ battle-spec.md
│  ├─ data-spec.md
│  ├─ architecture.md
│  ├─ m1-tasks.md
│  └─ OPEN_QUESTIONS.md     # agent 遇到规格空白时记录在这里
├─ packages/
│  ├─ battle-core/          # 纯逻辑：类型、RNG、结算、AI
│  ├─ data/                 # zod schema + JSON 数据表 + 校验 CLI
│  ├─ sim/                  # 无头对战模拟与平衡报告 CLI
│  └─ save/                 # 存档 schema 与迁移（M2）
├─ apps/
│  ├─ client/               # Vite + PixiJS + DOM 界面
│  └─ server/               # 联机服务端（M4）
└─ .github/workflows/ci.yml
```

## 3. 包依赖规则

| 包 | 可以依赖 | 禁止 |
| --- | --- | --- |
| battle-core | 无（类型定义在本包内） | DOM、Node API、渲染库、任何 I/O |
| data | battle-core（仅类型）、zod | 运行时依赖客户端或服务端 |
| sim | battle-core、data | 客户端代码 |
| client | battle-core、data、save | 直接计算战斗结果 |
| server | battle-core、data | 信任客户端发来的结果 |

依赖方向用 ESLint 规则强制，违反则 CI 失败。

## 4. 确定性规则（battle-core）

- 禁止 `Math.random`、`Date.now`、`performance.now`，用 ESLint 的限制规则强制。
- 伤害路径只用整数运算和 `Math.floor`，不用幂、对数、三角函数。
- 不依赖 `Map`/`Set`/对象键的遍历顺序；需要顺序时用数组并显式排序，比较函数必须有完整的平局规则。
- RNG 为 mulberry32，种子是 32 位无符号整数，`next()` 返回以 4294967296 为分母的小数；RNG 状态作为战斗状态的一部分，可序列化。
- `resolveRound` 不修改传入状态，返回新状态和事件列表。

## 5. 数据流

1. 客户端界面收集玩家指令，生成 `Command[]`。
2. 调用 `resolveRound`，得到新状态和 `BattleEvent[]`。
3. 表现层把每个事件映射为一个动画步骤并排队播放；支持跳过和 2 倍速。
4. 动画播完后重新读取状态进入下一回合。客户端不自己算伤害、不自己判胜负。

界面分层：Pixi 画布负责战场表现；DOM 负责菜单、文字、物品栏（便于排版和适配手机）。状态用一个简单的 store，不引入重型状态库。

## 6. 测试与质量门

- 命令：`pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm data:validate`、`pnpm sim -- --stage 1-3 --runs 1000`。CI 对前四项全部强制通过。
- battle-core 行覆盖率不低于 90%；每条规则至少有一个测试，测试名或注释标明对应规格节号（例如 `spec §6`）。
- 黄金测试：固定种子的完整战斗事件日志保存为快照，快照变化必须来自规格变化，不允许为了让测试通过而直接更新快照。
- 平衡模拟：`sim` 包跑大量对局，输出胜率、平均回合数、平均剩余生命和胜局剩余生命比例，用来调数值。默认使用自动战斗档案；`--policy smart` 改用聪明玩家策略，定义见 [M1 任务清单的 M1.5 节](m1-tasks.md)。

## 7. 存档

M1 不需要存档。M2 起：存档是带 `schemaVersion` 的 JSON，迁移写成纯函数并有测试；浏览器中用 IndexedDB 保存。单机存档不防篡改；联机阶段的数据以服务端为准。

## 8. 美术与音频资源

- M1 用纯色块加名字作为占位，不阻塞程序开发。
- 正式资源放在 `apps/client/public/assets/`，命名为 `units/<species_id>/idle.webp` 这类路径，图片用 webp。
- 原型里的立绘在确认版权之前不进入正式仓库。
- **本地美术包**（2026-12-04）：`pnpm art:import [原型目录]` 把原型《山海灵契》（原 game-01）的立绘和场景从 `art/prototype/`（被 git 忽略，只在本机）复制到 `apps/client/public/art-local/`，并生成 `manifest.json`，登记每张立绘原始的朝向。该目录已被 `.gitignore` 忽略，只用于本机试玩。客户端启动时读取清单，缺少清单或个别文件时改用程序绘制的造型和青绿山水背景，玩法不受影响。界面配色沿用原型的青绿宣纸：松绿 `#193f39`、青 `#276558`、宣纸 `#f5f1e6`、金 `#c99445`、朱 `#b95732`，标题用宋体。美术设定、出图提示词与新图的放置方式见 [美术设定](art-bible.md)；`art/incoming/` 里按 ID 命名的新图会覆盖原型的同名图，同样只留在本机。
- **打击反馈与音效**（2026-12-07，移植自原型）：`apps/client/src/impact.ts` 只读 battle-core 事件，翻译成反馈：
  - 物攻：打击音和刀光。
  - 法术：起手法阵，命中用法术音。
  - 暴击：暴击音、星芒和震屏。首领的命中也震屏。
  - 护盾全额吸收：护体灵光。
  - 治疗、获得状态、胜利：各有提示音。

  命中时攻受双方顿帧 55 ms，目标闪白 2 帧，并从 1.22 × 0.80 挤压回弹；2 倍速时这些时长减半。系统设置了减少动态效果时，不挤压也不震屏。`apps/client/src/sound.ts` 用程序合成 7 个音效，不需要音频文件；顶栏有音效开关，选择记在浏览器本地。页面上所有按钮都有按下音。原型参数见 [reference/game-01](reference/game-01/README.md)。

## 9. 联机阶段概要（M4，届时再写详细规格）

- 服务端用 Node 运行同一个 battle-core，客户端只发指令，不发结果。
- WebSocket 消息用 zod 校验；数据库 PostgreSQL，缓存与限流用 Redis。
- 货币和物品变动写追加式流水，便于审计复制漏洞和工作室。
- 战斗保存种子加指令，可完整回放并用于申诉和反作弊。

## 10. 主要风险

| 风险 | 对策 |
| --- | --- |
| 安卓 WebView 性能 | 战场用轻量精灵和补间动画，尽早在真机上测试，不达标再考虑原生引擎 |
| 动画制作流程缺失 | M1 用帧动画加补间，骨骼动画留到有美术资源之后 |
| 核心包被污染依赖 | ESLint 依赖方向规则 + CI |
| 规格与代码漂移 | 每个 PR 必须说明对应的规格节号；规格变更和代码变更在同一个 PR |
