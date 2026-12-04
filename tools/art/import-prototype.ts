// 把原型《山海灵契》（game-01）的立绘与场景复制为本地美术包，仅供本机试玩。
// 产物在 apps/client/public/art-local/，已被 .gitignore 忽略，不进入仓库（AGENTS.md 规则 8）。
// 用法：pnpm art:import [原型目录，默认 ../game-01]
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const source = resolve(root, process.argv[2] ?? '../game-01');
const assets = join(source, 'public/assets');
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

if (!existsSync(assets)) {
  console.error(`找不到原型素材目录：${assets}`);
  process.exit(1);
}
const manifest = {
  source: 'game-01 prototype (local only)',
  units: {} as Record<string, { src: string; facing: string }>,
  scenes: {} as Record<string, { src: string }>,
};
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
writeFileSync(join(target, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(
  `已导入 ${Object.keys(manifest.units).length} 张立绘、${Object.keys(manifest.scenes).length} 张场景到 ${target}`,
);
