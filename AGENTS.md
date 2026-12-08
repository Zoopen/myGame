# AGENTS.md

本文件是 AI agent 每次开工前必读的工作说明。项目：《万灵录》（暂定名），山海经题材的可爱异兽回合制游戏，核心承诺是“不卖战力”。

## 事实来源

规格文档在 `docs/` 目录（从 Claude Docs 导出的 Markdown），优先级从高到低：

1. `docs/battle-spec.md`：战斗规则、公式、事件日志、验收用例
2. `docs/data-spec.md`：数据表结构与初版数值
3. `docs/architecture.md`：技术选型、包依赖规则、确定性规则
4. `docs/m1-tasks.md`：当前里程碑的任务清单与验收标准

`docs/reference/game-01/` 是前身原型《山海灵契》的设计文档与源码，只作借鉴，不是规格，也不参与构建。要采用其中的玩法或数值，先写进上面的规格文档。

规格没有写到的内容：不要自己编。把问题追加到 `docs/OPEN_QUESTIONS.md`，选最保守的实现，并在 PR 描述里标注。

## 技术栈与目录

TypeScript（strict）、pnpm workspaces、Vite、PixiJS、Vitest、fast-check、zod。

- `packages/battle-core`：纯逻辑（类型、RNG、结算、AI），零外部依赖
- `packages/data`：zod schema、JSON 数据表、校验 CLI
- `packages/sim`：无头对战模拟与平衡报告
- `apps/client`：Pixi 战场 + DOM 界面
- `apps/server`：联机服务端（M4 才开始，现在不要动）

## 常用命令

```
pnpm install
pnpm typecheck
pnpm lint
pnpm test
pnpm data:validate
pnpm sim -- --stage 1-3 --runs 1000
pnpm dev
```

提交前 `typecheck`、`lint`、`test`、`data:validate` 必须全部通过。

## 硬性规则

1. `battle-core` 里禁止使用 `Math.random`、`Date.now`、`performance.now`，也不得引入 DOM、Node API 或任何 I/O。所有随机数来自传入的 rng。
2. 伤害路径只用整数运算和 `Math.floor`；倍率一律是千分数整数。不要用幂、对数、三角函数。
3. 不依赖 `Map`/`Set`/对象键的遍历顺序；需要顺序时用数组并显式排序，比较函数必须有完整的平局规则。
4. 客户端和服务端永远不自己计算战斗结果，只消费 `battle-core` 输出的事件。
5. 数值调整只改 `packages/data/tables/*.json`，不要把数值写进代码。
6. 不要修改公式或规则，除非同一个 PR 同时修改了对应的规格文档。
7. 不要新增依赖，除非任务明确要求；确需新增时在 PR 描述里说明理由。
8. 不要把原型立绘或任何来源不明的素材放进仓库。M1 使用占位色块。
9. 不要更新黄金测试快照来让测试通过；快照变化必须来自规格变化。

## 工作流程

1. 读本文件，再读任务对应的规格节，不要通读整个仓库。
2. 先写会失败的测试，测试名或注释标明规格节号（例如 `spec §6`）。
3. 写最小实现让测试通过，再重构。
4. 运行全部质量门。
5. 一个任务一个 PR。PR 描述写：任务编号、对应规格节号、新增或修改的测试、新增的开放问题。

## 代码约定

- 标识符用英文，注释可以用中文。
- 数据表 ID 用 `snake_case`，永不复用或改名。
- 不写没有被任何测试或任务引用的“预留”功能。
- `battle-core` 的覆盖率不低于 90%。

## 完成的定义

任务的验收标准全部满足，质量门全部通过，规格与代码一致，开放问题已记录。做不到时直接说明做不到的部分，不要隐藏或用占位实现冒充完成。
