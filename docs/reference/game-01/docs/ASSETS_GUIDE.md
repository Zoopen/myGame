# 接入音效与序列帧

把素材按下表命名，直接放进对应目录。同一规格的素材可以直接换文件。帧数、列数、帧率或音色变化时，修改 [assetsManifest.ts](../src/data/assetsManifest.ts)。

## 音效

放入 `public/assets/audio/`。每个槽位依次尝试 WAV、OGG、MP3，任选一种即可。短音推荐单声道 44.1 或 48 kHz、起音贴近文件开头，尾部留出自然衰减。界面右上角可开启音效，开关跟随存档。

| 推荐文件名 | 触发点与程序化音色 |
| --- | --- |
| sfx_hit.wav | 普通物攻、弹射、反扑及破阵命中。12 ms 白噪声叠加 220 → 70 Hz 低音 |
| sfx_crit.wav | 必杀命中。下潜低音、瞬态噪声与两层金属泛音 |
| sfx_magic.wav | 法术命中、甘露术起手。上滑正弦音与和弦 |
| sfx_heal.wav | 实际回复、佩戴或摘符。柔和的上行三音 |
| sfx_click.wav | 可操作按钮。木质短敲叠玉石高音 |
| sfx_reroll.wav | 洗宠和单纹重铸。三次错开的铃音 |
| sfx_success.wav | 洗出变异（含初契满攻资）、打书成功、护符成双、结契。清亮尾音 |

程序音与外部录音使用同一个播放节点。连击第二击音高乘 1.10，暴击乘 0.85，第二击同时暴击为 0.935。倍速调整动作节拍，保持音色与音高规则。

## 特效贴图

放入 `public/assets/vfx/`，优先透明 WebP，也接受同名透明 PNG。推荐每格 128 × 128 或 256 × 256 px。长方形格也可使用，播放器保留格子的宽高比。下列整图尺寸按 128 px 方格计算。

| 推荐文件名 | 默认画面 | 有效帧 | 列 × 行 | 帧率 | 推荐整图尺寸 |
| --- | --- | ---: | --- | ---: | --- |
| vfx_slash.webp | 青白刀弧 | 8 | 8 × 1 | 24 fps | 1024 × 128 |
| vfx_magic.webp | 脚下青金法阵 | 12 | 4 × 3 | 24 fps | 512 × 384 |
| vfx_crit.webp | 金色星芒爆裂 | 10 | 5 × 2 | 30 fps | 640 × 256 |
| vfx_buff.webp | 灵气与光屑上升 | 12 | 6 × 2 | 24 fps | 768 × 256 |

**ArtCraft / AniCraft / EffectCraft 对接。** 将动画导出或拼合成一张等格透明 Sprite Sheet。第一帧在左上，从左至右、从上至下排列。所有帧保留相同画布和中心锚点，将脚下法阵居中绘制。关闭逐帧裁边、旋转打包、格间距和外边距。导出后将有效帧数填入 `frames`，每行格数填入 `columns`，播放速率填入 `fps`。水平单行令 `columns = frames`。末行可以留空，行数取有效帧数除以列数并向上取整。零散 PNG、带 frame rect 的紧凑图集先重新排成等格表，再放进目录。

**加载与发布。** 开发服务自动发现素材，文件变化后页面重新加载并解码。静态发布请在投放后运行 `npm run build`，完整部署 `dist/`。新增文件名随构建进入索引，替换已索引的同名文件可直接更新静态文件，并刷新页面及其缓存。游戏启动时仅预读存在的槽位，解码就绪后下一次播放自动使用外部文件。空槽、读取超时、404、坏文件或网格不齐时继续使用下一个可用格式或程序化反馈。加载过程不会延迟命中、扣血或养成结算。

## 接入新交互

- 战斗核心发出稳定的招式键、实际目标、暴击结果和连击段位。将招式键加入 `moveFeedback`，选择 `feedback` 中的音效、特效及节奏组合。新增强震机制使用 `heavy`。弹射每次落点单独提交，群攻一次提交全部目标。
- 普通按钮使用 `data-act`，自动继承 `interactionFeedback.press`。新增养成结果在 `interactionFeedback` 中声明映射，核心返回成功后，在重绘后的结果节点调用 `interfaceFeedback`。
- 联调时分别用空槽和实际素材播放一次。在 1× / 2× 检查连击、暴击和法阵的落点，并确认动画结束后临时节点释放。打开静音后应继续看到视觉反馈。

## 免费素材与署名

- Kenney 的游戏素材页使用 CC0，可从音效与效果包选取单项。[Kenney 素材](https://kenney.nl/assets) · [许可说明](https://kenney.nl/support)
- itch.io 可从明确标注 CC0 的透明序列帧包开始，下载时核对作者页与包内说明。[PVFX Foundry 作者页](https://nerijs.itch.io/pvfx-foundry)
- OpenGameArt 可按 CC0 筛选，再核对作品页的许可证、作者和署名要求。[OpenGameArt 素材库](https://opengameart.org/)
- Freesound 在单条声音页面展示授权。选择 Creative Commons 0，保存声音原页链接。[Freesound 许可说明](https://freesound.org/help/faq/#licenses)
- 将实际使用的文件记入 [CREDITS.md](../public/CREDITS.md)，构建会将它放在发行目录根部。采用 CC BY 时在发行物的署名页面或随包清单保留作者、作品来源、许可证版本与链接、改动说明及原有声明。[CC BY 4.0 条款](https://creativecommons.org/licenses/by/4.0/)
