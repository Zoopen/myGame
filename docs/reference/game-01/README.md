# 前身原型《山海灵契 · 灵兽游记》（原 game-01）

2026-12-07 并入。《山海灵契》是《万灵录》之前的单机原型：三章九关加第四章首关，5 种可出战灵宠，洗炼、兽诀、护符、图鉴加成齐全，有程序化音效和打击感。两个项目题材与目标重叠，此后只维护本仓库。

**这里的内容只作借鉴，不是规格。** 规则与数值以 `docs/` 下的规格文档为准；要采用这里的玩法或数值，先写进规格（见根目录 AGENTS.md）。本目录被 ESLint 忽略，也不在 TypeScript 与测试的范围内。

## 目录

| 位置 | 内容 |
| --- | --- |
| [docs/GDD.md](docs/GDD.md) | 玩法与数值边界：三种流派、洗炼保底、兽诀与护符、图鉴加成、顿帧与震屏参数 |
| [docs/DATA_SCHEMA.md](docs/DATA_SCHEMA.md) | 存档结构与 v1→v2 迁移 |
| [docs/ASSETS_GUIDE.md](docs/ASSETS_GUIDE.md) | 音效与序列帧的命名、网格规格、加载回退，以及 CC0 免费素材来源与署名做法 |
| [docs/GEMINI_HANDOFF.md](docs/GEMINI_HANDOFF.md) | 2026-11-30 的完整交接：玩家能玩到什么、要保留的体验、下一步建议、已核对的回合数基线 |
| [docs/CHANGELOG.md](docs/CHANGELOG.md) | 原型的版本记录 |
| [AGENTS.game-01.md](AGENTS.game-01.md) | 原型的设计红线与“视听反馈铁律” |
| [research/pet-switching-analysis.md](research/pet-switching-analysis.md) | 根据公开战报分析什么时候值得换宠、养第二只宠物的理由 |
| [archive/](archive/) | 原型里已废弃的草案：四场明牌零随机教学战配置、对应的推演引擎伪代码、单页试玩《珍珑残局》 |
| `src/`、`scripts/`、根目录配置 | 原型源码（Vite + 严格 TS，core 与 ui 分层），保留原有目录结构，文档里的相对链接仍然有效 |

## 值得借鉴的部分

打击感和程序化音效已在 2026-12-07 移植到客户端（见 architecture.md 第 8 节“打击反馈与音效”）。序列帧特效的外部素材覆盖还没有做。

| 原型里的东西 | 位置 | 对《万灵录》的用处 |
| --- | --- | --- |
| 打击感：顿帧、闪白、挤压回弹、暴击微震，1×/2× 节拍减半 | `src/ui/juiceController.ts`、`src/ui/battleEffects.ts`、`src/styles/feedback.css`，参数见 GDD “战斗与养成反馈” | 客户端战场目前没有打击反馈。可按 battle-core 事件触发，规则 4 不受影响 |
| 程序化音效（7 个）与外部音频覆盖 | `src/ui/soundManager.ts`、`src/data/assetsManifest.ts` | 现在没有任何声音；免素材即可先有声 |
| 等格序列帧特效播放与回退 | `src/ui/vfxPlayer.ts`、`src/ui/assetFiles.ts`、ASSETS_GUIDE | 将来接入特效素材时沿用同一套规格 |
| 洗炼保底、兽诀两格免费拆换、护符五铸保底、一键流派 | `src/core/petSystem.ts`、`src/core/progression.ts`、GDD | 与养成原型（`docs/proto-growth.md`）的洗练、灵器直接相关；“不卖战力”下的保底思路可复用 |
| 图鉴加成：普通 +2% 气血、变异 +1% 暴击、神兽 +3% 伤害 | GDD、`src/data/pets.ts` | 收集神兽的长期价值，对应负责人最在意的收集乐趣 |
| 图鉴页、赏绘与立绘点击回应、游记短文 | `src/ui/atlasView.ts`、`src/data/stories.ts` | 神兽录与收集展示 |
| 青绿宣纸配色与纸纹 | `src/styles/main.css`、`src/styles/textures.css` | 本仓库界面已沿用这套配色，纹理可直接参考 |
| 首领一句话机制（合甲、破甲接力换宠） | GDD、HANDOFF | 给旧宠上场理由的成例 |

## 没有并入的部分

- **立绘、场景与单文件试玩版**：负责人用 ChatGPT 生成的原型美术。按 AGENTS 规则 8 不进仓库，搬到了本机的 `art/prototype/`（已被 git 忽略）：`assets/sprites`、`assets/scenes`，以及可双击试玩的 `builds/shanhai-lingqi.html` 和冻结版 `builds/shanhai-lingqi.backup.html`。`pnpm art:import` 默认从这里读取。
- **`research/huantangzhi/`**：从商业游戏《幻唐志》提取的素材与安装包，约 9.4 GB。不得用于本项目，没有搬入，仍留在原 game-01 目录。只搬了其中一篇文字分析（上表的换宠分析）。
- `node_modules/`、`dist/`、`package-lock.json`：可由源码重新生成。
