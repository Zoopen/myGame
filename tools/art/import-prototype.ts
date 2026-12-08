// 把本地美术复制为美术包，仅供本机试玩。来源有两个，后者覆盖前者：
// 1. 原型《山海灵契》（原 game-01）的立绘与场景，已搬到 art/prototype/assets/；
// 2. art/incoming/ 下按 ID 命名的新图（docs/art-bible.md 第 6 节），立绘一律面朝左侧。
// 产物在 apps/client/public/art-local/，这几处都被 .gitignore 忽略，不进入仓库（AGENTS.md 规则 8）。
// 用法：pnpm art:import [原型目录，默认 art/prototype；也接受带 public/assets/ 的旧原型目录]
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const source = resolve(root, process.argv[2] ?? 'art/prototype');
const assets = existsSync(join(source, 'assets'))
  ? join(source, 'assets')
  : join(source, 'public/assets');
const incoming = join(root, 'art/incoming');
const target = join(root, 'apps/client/public/art-local');

// facing：原图中角色面朝的方向，战场按阵营决定是否水平翻转。
const units: Record<string, { file: string; facing: 'left' | 'right' }> = {
  hero_wayfarer: { file: 'sprites/hero.webp', facing: 'left' },
  jiuweihu: { file: 'sprites/fox.webp', facing: 'right' },
  xuangui: { file: 'sprites/turtle.webp', facing: 'left' },
  lushu: { file: 'sprites/deer.webp', facing: 'right' },
  qingya_ling: { file: 'sprites/sprout.webp', facing: 'right' },
  chisan_gu: { file: 'sprites/shroom.webp', facing: 'right' },
  cangyan_wolf_king: { file: 'sprites/wolf.webp', facing: 'right' },
};
const scenes: Record<string, string> = {
  '1-1': 'scenes/scene-0.webp',
  '1-2': 'scenes/scene-1.webp',
  '1-3': 'scenes/scene-2.webp',
};

if (!existsSync(assets) && !existsSync(incoming)) {
  console.error(`找不到美术来源：${assets} 和 ${incoming} 都不存在`);
  process.exit(1);
}
const manifest = {
  source: 'local only: art/prototype + art/incoming',
  units: {} as Record<string, { src: string; facing: string }>,
  scenes: {} as Record<string, { src: string }>,
};
// 重新生成整个美术包，避免残留旧扩展名的文件。
rmSync(target, { recursive: true, force: true });
mkdirSync(join(target, 'units'), { recursive: true });
mkdirSync(join(target, 'scenes'), { recursive: true });
for (const [id, { file, facing }] of Object.entries(units)) {
  if (!existsSync(join(assets, file))) continue;
  copyFileSync(join(assets, file), join(target, 'units', id + '.webp'));
  manifest.units[id] = { src: `units/${id}.webp`, facing };
}
for (const [id, file] of Object.entries(scenes)) {
  if (!existsSync(join(assets, file))) continue;
  copyFileSync(join(assets, file), join(target, 'scenes', id + '.webp'));
  manifest.scenes[id] = { src: `scenes/${id}.webp` };
}
// art/incoming 里的新图：文件名即物种 ID 或关卡编号。
const images = (dir: string) =>
  existsSync(dir)
    ? readdirSync(dir)
        .filter((name) => ['.png', '.webp'].includes(extname(name).toLowerCase()))
        .sort()
    : [];
let fresh = 0;
for (const kind of ['units', 'scenes'] as const) {
  for (const name of images(join(incoming, kind))) {
    const id = name.slice(0, -extname(name).length);
    const file = `${kind}/${id}${extname(name).toLowerCase()}`;
    copyFileSync(join(incoming, kind, name), join(target, file));
    if (kind === 'units') manifest.units[id] = { src: file, facing: 'left' };
    else manifest.scenes[id] = { src: file };
    fresh++;
  }
}
writeFileSync(join(target, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(
  `已导入 ${Object.keys(manifest.units).length} 张立绘、${Object.keys(manifest.scenes).length} 张场景（其中 art/incoming 新图 ${fresh} 张）到 ${target}`,
);
