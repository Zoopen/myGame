import {
  Application,
  Assets,
  ColorMatrixFilter,
  Container,
  Graphics,
  GraphicsPath,
  Sprite,
  Text,
} from 'pixi.js';
import type { Texture } from 'pixi.js';
import type { BattleState, Element, RoundEvent, Side, Slot, Unit } from '@wanlinglu/battle-core';
import type { Tables } from '@wanlinglu/data';
import type { ArtPack } from './art.ts';
import { createCueReader, impactTiming } from './impact.ts';
import type { Cue, VfxId } from './impact.ts';
import { statusName } from './event-text.ts';
import { bossTelegraphs } from './telegraph.ts';
import { elementColors, iconSvg, statusIcon } from './icons.ts';
import type { IconId } from './icons.ts';

// 青绿宣纸配色，与 style.css 的变量保持一致。
export const colors = {
  paper: 0xf5f1e6,
  ink: 0x243f37,
  pine: 0x193f39,
  teal: 0x276558,
  jade: 0x5f9e86,
  gold: 0xc99445,
  vermilion: 0xb95732,
  hp: 0x4f9a6e,
  hpEnemy: 0xc4573a,
  mp: 0x4a7fb0,
};
const serif = ['Songti SC', 'STSong', 'Noto Serif CJK SC', 'Source Han Serif SC', 'serif'];
const destroyOwned = { children: true, context: true, style: true };

// 斜角对阵：我方在右下、敌方在左上，以场地中心点对称。
// 每排沿「/」方向排开，前排靠近中心；lane 为槽位在排内的位置。
// 中心略偏左，给右侧操作栏留出位置。
export const fieldCenter = { x: 0.45, y: 0.62 };
const rows = { front: { x: 0.13, y: 0.1 }, back: { x: 0.25, y: 0.19 } };
const along = { x: 0.1, y: -0.08 };
const lane = [0, -1, 1, -0.5, 0.5] as const;

export function slotPosition(side: Side, slot: Slot, width: number, height: number) {
  const row = slot < 3 ? rows.front : rows.back;
  const px = fieldCenter.x + row.x + lane[slot] * along.x;
  const py = fieldCenter.y + row.y + lane[slot] * along.y;
  const x = side === 'player' ? px : 2 * fieldCenter.x - px;
  const y = side === 'player' ? py : 2 * fieldCenter.y - py;
  // 纵深：画面越靠下越近。
  const depth = Math.min(1, Math.max(0, (y - 0.35) / 0.5));
  return { x: width * x, y: height * y, depth };
}

// 立绘在纵深 1、缩放 1 时的显示高度（像素）。人物最高，宠物约为人物的三分之二，首领最大。
const heights: Record<string, number> = {
  hero_wayfarer: 160,
  jiuweihu: 107,
  xuangui: 100,
  lushu: 122,
  bifang: 110,
  zheng: 115,
  qingya_ling: 84,
  chisan_gu: 90,
  cangyan_wolf_king: 172,
};

export function displayHeight(speciesId: string, boss: boolean) {
  return heights[speciesId] ?? (boss ? 180 : 105);
}

export function pieceScale(width: number, height: number) {
  return Math.max(0.45, Math.min(1.35, width / 820, height / 470));
}

export function eventMarker(event: RoundEvent) {
  switch (event.t) {
    case 'Damage':
      if (!event.amount && event.absorbed)
        return { unitId: event.targetId, text: '护盾 ' + event.absorbed, color: colors.gold };
      return {
        unitId: event.targetId,
        text: (event.crit ? '暴击 ' : '') + '−' + event.amount,
        color: event.crit ? 0xe0a030 : 0xd2462c,
        big: event.crit,
      };
    case 'Heal':
      return { unitId: event.targetId, text: '+' + event.amount, color: 0x3f9b62 };
    case 'Death':
      return { unitId: event.unitId, text: '退场', color: 0x6f6a5e };
    case 'StatusApplied':
      return { unitId: event.targetId, text: statusName(event.status), color: 0x9a7424 };
    case 'StatusResisted':
      return { unitId: event.targetId, text: '抵抗', color: 0x9a7424 };
    case 'ActionSkipped':
      return event.reason === 'stun'
        ? { unitId: event.actorId, text: '眩晕', color: 0x9a7424 }
        : undefined;
    case 'ActionFizzled':
      return { unitId: event.actorId, text: '落空', color: 0x6f6a5e };
    case 'CommandFallback':
      return { unitId: event.actorId, text: '改用普攻', color: 0x6f6a5e };
    default:
      return undefined;
  }
}

const elementColor: Record<Element, { body: number; belly: number; ear: number }> = {
  fire: { body: 0xe58a5b, belly: 0xfbe2c8, ear: 0xc4573a },
  water: { body: 0x76b5c4, belly: 0xe3f1ee, ear: 0x3f8193 },
  wood: { body: 0x8cbf72, belly: 0xeef4d9, ear: 0x5b8f4b },
  metal: { body: 0xd8c38a, belly: 0xfaf2da, ear: 0xa98d4e },
  earth: { body: 0xb8946a, belly: 0xf2e3cc, ear: 0x7d5f3f },
  none: { body: 0xe6d3b3, belly: 0xfbf3e4, ear: 0x9a7d5a },
};

// 没有立绘时的程序造型：圆滚滚的「灵兽团子」，按五行着色，面朝右侧。
function drawCritter(element: Element, boss: boolean, hero: boolean) {
  const c = elementColor[element];
  const g = new Graphics();
  const s = boss ? 1.25 : 1;
  g.ellipse(-22 * s, -6, 12 * s, 8).fill(c.ear);
  g.ellipse(20 * s, -6, 12 * s, 8).fill(c.ear);
  if (boss) {
    g.poly([-30, -96, -18, -128, -8, -100]).fill(0xe9e0c8);
    g.poly([14, -100, 26, -130, 36, -94]).fill(0xe9e0c8);
  } else {
    g.poly([-34 * s, -70 * s, -40 * s, -108 * s, -12 * s, -84 * s]).fill(c.ear);
    g.poly([10 * s, -86 * s, 34 * s, -110 * s, 32 * s, -70 * s]).fill(c.ear);
  }
  g.ellipse(0, -46 * s, 46 * s, 44 * s).fill(c.body);
  g.ellipse(6 * s, -32 * s, 28 * s, 24 * s).fill(c.belly);
  if (hero) g.circle(-6, -98, 13).fill(0x2c2a28).rect(-4, -88, 4, 8).fill(0xb95732);
  for (const x of [-4, 24]) {
    g.ellipse(x * s, -56 * s, 7 * s, 9 * s).fill(0x2b2622);
    g.circle((x + 2.5) * s, -59 * s, 2.6 * s).fill(0xffffff);
  }
  g.ellipse(-12 * s, -40 * s, 7 * s, 4 * s).fill({ color: 0xf08c7c, alpha: 0.55 });
  g.ellipse(34 * s, -40 * s, 6 * s, 4 * s).fill({ color: 0xf08c7c, alpha: 0.55 });
  g.moveTo(8 * s, -44 * s)
    .quadraticCurveTo(12 * s, -39 * s, 16 * s, -44 * s)
    .stroke({ color: 0x2b2622, width: 2 });
  if (boss) g.ellipse(4, -78, 30, 10).fill({ color: 0x5b6f63, alpha: 0.5 });
  return { view: g, height: 96 * s, facing: 'right' as const };
}

interface UnitView {
  unit: Unit;
  root: Container;
  body: Container;
  shield: Graphics;
  ring: Graphics;
  hud: Container;
  bars: Graphics;
  hpText: Text;
  statusRow: Container;
  badge: Container;
  bodyHeight: number;
  home: { x: number; y: number };
  phase: number;
  dying: boolean;
  /** 受击挤压，与待机呼吸相乘。 */
  squash: { x: number; y: number };
}

interface Tween {
  elapsed: number;
  duration: number;
  update(t: number): void;
  done?(): void;
  /** 属于某个单位的姿势动画，顿帧时暂停。 */
  owner?: string;
}

function text(value: string, size: number, fill: number, weight = '700') {
  const t = new Text({
    text: value,
    style: {
      fontFamily: serif,
      fontSize: size,
      fontWeight: weight as '700',
      fill,
      stroke: { color: colors.paper, width: Math.max(3, size / 5), join: 'round' },
    },
  });
  t.anchor.set(0.5);
  return t;
}

const ease = (t: number) => 1 - (1 - t) ** 3;

export interface Battlefield {
  setStage(stageId: string): void;
  setSpeed(value: 1 | 2): void;
  render(next: BattleState, event?: RoundEvent, playbackSpeed?: 1 | 2): void;
  mark(targets: readonly string[], actorId?: string): void;
  onPick(handler: (unitId: string) => void): void;
  /** 每个带视听反馈的事件回调一次，用来播放音效。 */
  onCue(handler: (cue: Cue) => void): void;
  destroy(): void;
}

export async function createBattlefield(
  host: HTMLElement,
  tables: Tables,
  art: ArtPack,
): Promise<Battlefield> {
  const app = new Application();
  await app.init({
    width: Math.max(1, host.clientWidth),
    height: Math.max(1, host.clientHeight),
    resolution: Math.min(2, window.devicePixelRatio || 1),
    autoDensity: true,
    antialias: true,
    backgroundAlpha: 0,
    preference: ['webgl', 'canvas'],
  });
  app.canvas.setAttribute('role', 'img');
  app.canvas.setAttribute('aria-label', '战场：双方阵位与战斗动画');
  host.appendChild(app.canvas);

  const textures = new Map<string, Texture>();
  await Promise.all(
    [...art.units.values(), ...[...art.scenes.values()].map((url) => ({ url }))].map(
      async ({ url }) => {
        try {
          textures.set(url, await Assets.load<Texture>(url));
        } catch {
          // 单个文件损坏或缺失时退回程序造型。
        }
      },
    ),
  );

  const backdrop = new Container();
  const pieces = new Container();
  const effects = new Container();
  pieces.sortableChildren = true;
  app.stage.addChild(backdrop, pieces, effects);

  const species = new Map(tables.species.map((s) => [s.id, s]));
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const views = new Map<string, UnitView>();
  const tweens: Tween[] = [];
  let stageId = '';
  let state: BattleState | undefined;
  let speed = 1;
  let clock = 0;
  let marks: { targets: readonly string[]; actorId?: string } = { targets: [] };
  let pick: ((unitId: string) => void) | undefined;
  let cueHandler: ((cue: Cue) => void) | undefined;
  const readCue = createCueReader(tables);
  // 顿帧剩余的真实毫秒数、闪白剩余的绘制帧数，按单位记录。
  const holds = new Map<string, number>();
  const flashes = new Map<string, number>();
  const white = new ColorMatrixFilter();
  white.matrix = [0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0];

  function animate(
    duration: number,
    update: (t: number) => void,
    done?: () => void,
    owner?: string,
  ) {
    tweens.push({ elapsed: 0, duration, update, done, owner });
  }

  function drawBackdrop() {
    for (const child of backdrop.removeChildren()) child.destroy(destroyOwned);
    const { width: w, height: h } = app.screen;
    const scene = art.scenes.get(stageId);
    const texture = scene && textures.get(scene);
    if (texture) {
      const sprite = new Sprite(texture);
      const cover = Math.max(w / texture.width, h / texture.height);
      sprite.scale.set(cover);
      sprite.anchor.set(0.5, 1);
      sprite.position.set(w / 2, h);
      backdrop.addChild(sprite);
    } else {
      // 程序绘制的青绿山水：天色、三层远山、雾带与草地。
      const g = new Graphics();
      const bands = 24;
      for (let i = 0; i < bands; i++) {
        const t = i / (bands - 1);
        const mix = (a: number, b: number) =>
          Math.round(((a >> 16) & 255) * (1 - t) + ((b >> 16) & 255) * t) * 65536 +
          Math.round(((a >> 8) & 255) * (1 - t) + ((b >> 8) & 255) * t) * 256 +
          Math.round((a & 255) * (1 - t) + (b & 255) * t);
        g.rect(0, (h * 0.62 * i) / bands, w, (h * 0.62) / bands + 1).fill(mix(0xdfeee6, 0xf7f0de));
      }
      const ridge = (base: number, amp: number, color: number, alpha: number, seed: number) => {
        const points: number[] = [0, h];
        for (let x = 0; x <= 16; x++) {
          const k = x / 16;
          const y =
            base -
            amp * (0.55 + 0.45 * Math.sin(k * 7.1 + seed) * Math.cos(k * 3.3 + seed * 2)) -
            amp * 0.35 * Math.abs(Math.sin(k * 13 + seed));
          points.push(k * w, h * y);
        }
        points.push(w, h);
        g.poly(points).fill({ color, alpha });
      };
      ridge(0.42, 0.2, 0x9cc4b2, 0.55, 1.3);
      ridge(0.5, 0.16, 0x5f9e86, 0.6, 2.7);
      g.rect(0, h * 0.46, w, h * 0.06).fill({ color: 0xffffff, alpha: 0.45 });
      ridge(0.58, 0.08, 0x3f7a64, 0.7, 4.1);
      g.rect(0, h * 0.56, w, h * 0.44).fill(0x9cc283);
      g.ellipse(w / 2, h * 0.78, w * 0.62, h * 0.24).fill({ color: 0xb4d293, alpha: 0.8 });
      for (let i = 0; i < 70; i++) {
        const x = ((i * 977) % 1000) / 1000;
        const y = 0.6 + (((i * 613) % 1000) / 1000) * 0.38;
        g.moveTo(x * w, y * h)
          .lineTo(x * w + 2, y * h - 7)
          .stroke({ color: 0x5b8f4b, alpha: 0.45, width: 1.4 });
      }
      backdrop.addChild(g);
    }
    // 底部压暗一点，让角色与浮字更清楚。
    const veil = new Graphics();
    for (let i = 0; i < 12; i++) {
      veil
        .rect(0, h * (0.7 + i * 0.025), w, h * 0.025 + 1)
        .fill({ color: colors.pine, alpha: 0.012 * i });
    }
    backdrop.addChild(veil);
  }

  function bodyFor(unit: Unit) {
    const row = species.get(unit.species);
    const boss = !!row?.isBoss;
    const unitArt = art.units.get(unit.species);
    const texture = unitArt && textures.get(unitArt.url);
    if (texture) {
      const sprite = new Sprite(texture);
      sprite.anchor.set(0.5, 0.96);
      const height = displayHeight(unit.species, boss);
      sprite.scale.set(height / texture.height);
      return { view: sprite as Container, height, facing: unitArt.facing, boss };
    }
    const critter = drawCritter(unit.element, boss, unit.species === 'hero_wayfarer');
    const height = displayHeight(unit.species, boss);
    critter.view.scale.set(height / critter.height);
    return { ...critter, height, boss };
  }

  function createView(unit: Unit): UnitView {
    const root = new Container();
    const ring = new Graphics();
    const shadow = new Graphics().ellipse(0, 0, 44, 13).fill({ color: colors.pine, alpha: 0.28 });
    const body = new Container();
    const { view, height, facing } = bodyFor(unit);
    // 我方面朝左上的敌阵，敌方面朝右下。
    const want = unit.side === 'player' ? 'left' : 'right';
    view.scale.x *= facing === want ? 1 : -1;
    body.addChild(view);
    const shield = new Graphics();
    const hud = new Container();
    hud.y = -height - 14;
    const name = species.get(unit.species)?.name ?? unit.species;
    const nameplate = text(`${name}  Lv${unit.level}`, 13, colors.ink);
    nameplate.y = -16;
    // 五行徽章：名字左侧的小圆章。
    const seal = new Container();
    seal.addChild(
      new Graphics()
        .circle(0, 0, 8)
        .fill(Number.parseInt(elementColors[unit.element].slice(1), 16))
        .stroke({ color: colors.gold, width: 1.2 }),
      icon(unit.element, colors.paper, 11),
    );
    seal.position.set(-nameplate.width / 2 - 10, -16);
    const bars = new Graphics();
    const hpText = text('', 10, colors.ink, '600');
    hpText.y = 13;
    const statusRow = new Container();
    statusRow.y = -36;
    const badge = new Container();
    badge.y = -58;
    hud.addChild(nameplate, seal, bars, hpText, statusRow, badge);
    root.addChild(ring, shadow, body, shield, hud);
    root.eventMode = 'static';
    root.cursor = 'pointer';
    root.on('pointertap', () => pick?.(unit.id));
    pieces.addChild(root);
    return {
      unit,
      root,
      body,
      shield,
      ring,
      hud,
      bars,
      hpText,
      statusRow,
      badge,
      bodyHeight: height,
      home: { x: 0, y: 0 },
      phase: unit.slot * 1.3 + (unit.side === 'enemy' ? 0.7 : 0),
      dying: false,
      squash: { x: 1, y: 1 },
    };
  }

  // 代码绘制的线条图标，居中于原点。
  function icon(id: IconId, color: number, size: number) {
    const g = new Graphics().svg(iconSvg(id, '#' + color.toString(16).padStart(6, '0')));
    g.scale.set(size / 24);
    g.position.set(-size / 2, -size / 2);
    return g;
  }

  function chip(label: string, fill: number, color: number = colors.paper, glyph?: IconId) {
    const c = new Container();
    const t = text(label, 11, color, '700');
    t.style.stroke = { color: fill, width: 0 };
    const iconSize = glyph ? 12 : 0;
    const gap = glyph && label ? 3 : 0;
    const w = Math.max(18, iconSize + gap + (label ? t.width : 0) + 10);
    c.addChild(
      new Graphics()
        .roundRect(-w / 2, -9, w, 18, 9)
        .fill(fill)
        .stroke({ color: colors.gold, width: 1, alpha: 0.8 }),
    );
    const left = -(iconSize + gap + (label ? t.width : 0)) / 2;
    if (glyph) {
      const g = icon(glyph, color, iconSize);
      g.x = left;
      c.addChild(g);
    }
    if (label) {
      t.x = left + iconSize + gap + t.width / 2;
      c.addChild(t);
    } else t.destroy();
    return c;
  }

  function updateView(view: UnitView, unit: Unit) {
    view.unit = unit;
    const w = 72;
    const g = view.bars;
    const hpColor = unit.side === 'player' ? colors.hp : colors.hpEnemy;
    g.clear();
    g.roundRect(-w / 2 - 2, -6, w + 4, 13, 4).fill({ color: colors.pine, alpha: 0.72 });
    g.roundRect(-w / 2, -4, w, 6, 3).fill(0x3a4a42);
    if (unit.hp > 0) g.roundRect(-w / 2, -4, (w * unit.hp) / unit.stats.maxHp, 6, 3).fill(hpColor);
    g.roundRect(-w / 2, 3, w, 2.5, 1).fill(0x3a4a42);
    if (unit.stats.maxMp > 0)
      g.roundRect(-w / 2, 3, (w * unit.mp) / unit.stats.maxMp, 2.5, 1).fill(colors.mp);
    view.hpText.text = `${unit.hp}/${unit.stats.maxHp}`;

    for (const child of view.statusRow.removeChildren()) child.destroy(destroyOwned);
    const statuses = unit.statuses.map((s) => {
      if (s.id === 'shield') return chip(String(s.value), colors.gold, colors.paper, 'shield');
      if (s.id === 'burn') return chip(String(s.stacks), colors.vermilion, colors.paper, 'fire');
      return chip('', colors.teal, colors.paper, statusIcon(s.id));
    });
    if (unit.defending) statuses.push(chip('', colors.pine, colors.paper, 'defend'));
    let x = -(statuses.reduce((sum, c) => sum + c.width + 4, -4) / 2);
    for (const c of statuses) {
      c.x = x + c.width / 2;
      x += c.width + 4;
      view.statusRow.addChild(c);
    }

    for (const child of view.badge.removeChildren()) child.destroy(destroyOwned);
    const heavy = state && bossTelegraphs(state, tables).find((t) => t.unitId === unit.id);
    if (heavy) {
      const badge = chip('蓄势 · ' + heavy.skill, colors.vermilion, 0xffe7b8);
      badge.scale.set(1.35);
      view.badge.addChild(badge);
    }

    view.shield.clear();
    if (unit.defending && unit.alive)
      view.shield
        .ellipse(0, -view.bodyHeight * 0.48, 56, view.bodyHeight * 0.56)
        .stroke({ color: colors.gold, width: 3, alpha: 0.75 })
        .fill({ color: 0xfff1c9, alpha: 0.12 });
    drawRing(view);
  }

  function drawRing(view: UnitView) {
    const g = view.ring;
    g.clear();
    const targeted = marks.targets.includes(view.unit.id);
    const acting = marks.actorId === view.unit.id;
    if (!view.unit.alive || (!targeted && !acting)) return;
    const color = acting
      ? colors.jade
      : view.unit.side === 'enemy'
        ? colors.vermilion
        : colors.gold;
    g.ellipse(0, 0, 54, 17).stroke({ color, width: 3, alpha: 0.9 });
    g.ellipse(0, 0, 46, 13).fill({ color, alpha: 0.18 });
  }

  function layout() {
    const { width, height } = app.screen;
    const scale = pieceScale(width, height);
    for (const view of views.values()) {
      const { x, y, depth } = slotPosition(view.unit.side, view.unit.slot, width, height);
      view.home = { x, y };
      view.root.position.set(x, y);
      view.root.scale.set(scale * (0.72 + depth * 0.4));
      view.root.zIndex = Math.round(y);
      // 小屏上角色可以缩小，但头顶的名字、血条与标签保持可读。
      view.hud.scale.set(Math.max(1, 0.78 / view.root.scale.y));
    }
  }

  function sync(next: BattleState) {
    const ids = next.units.map((u) => u.id).join();
    if (ids !== [...views.keys()].join()) {
      for (const view of views.values()) view.root.destroy(destroyOwned);
      views.clear();
      for (const unit of next.units) views.set(unit.id, createView(unit));
      layout();
    }
    for (const unit of next.units) {
      const view = views.get(unit.id)!;
      updateView(view, unit);
      if (!unit.alive && !view.dying) view.root.visible = false;
      if (unit.alive) {
        view.root.visible = true;
        view.root.alpha = 1;
        view.dying = false;
      }
    }
  }

  function float(unitId: string, value: string, color: number, big = false) {
    const view = views.get(unitId);
    if (!view) return;
    const scale = view.root.scale.y;
    const label = text(value, (big ? 30 : 22) * Math.max(0.8, scale), color, '900');
    const startY = view.home.y - (view.bodyHeight * 0.75 + 10) * scale;
    label.position.set(view.home.x + (Math.random() - 0.5) * 16, startY);
    effects.addChild(label);
    label.scale.set(big ? 1.6 : 1.2);
    animate(
      820,
      (t) => {
        label.y = startY - 46 * ease(t);
        label.scale.set((big ? 1.6 : 1.2) - (big ? 0.6 : 0.2) * Math.min(1, t * 4));
        label.alpha = t < 0.7 ? 1 : (1 - t) / 0.3;
      },
      () => label.destroy(destroyOwned),
    );
  }

  function banner(value: string, color: number = colors.pine) {
    const { width, height } = app.screen;
    const label = text(value, Math.max(26, Math.min(48, width / 18)), color, '900');
    label.position.set(width / 2, height * 0.3);
    label.alpha = 0;
    effects.addChild(label);
    animate(
      900,
      (t) => {
        label.alpha = t < 0.2 ? t / 0.2 : t > 0.75 ? (1 - t) / 0.25 : 1;
        label.scale.set(0.9 + 0.1 * ease(Math.min(1, t * 3)));
      },
      () => label.destroy(destroyOwned),
    );
  }

  function lunge(actorId: string, targetId?: string) {
    const actor = views.get(actorId);
    if (!actor) return;
    const target = targetId ? views.get(targetId) : undefined;
    const { x, y } = actor.home;
    if (target && target.unit.side !== actor.unit.side) {
      const dx = (target.home.x - x) * 0.42;
      const dy = (target.home.y - y) * 0.42;
      animate(
        420,
        (t) => {
          const k = t < 0.45 ? ease(t / 0.45) : 1 - ease((t - 0.45) / 0.55);
          actor.root.position.set(x + dx * k, y + dy * k);
        },
        () => actor.root.position.set(x, y),
        actorId,
      );
    } else {
      animate(
        380,
        (t) => actor.root.position.set(x, y - Math.sin(Math.PI * t) * 18),
        undefined,
        actorId,
      );
    }
  }

  // 命中节奏（移植自原型）：攻受双方顿帧，目标闪白并挤压回弹，重击再震屏。
  function strike(cue: Cue) {
    const target = cue.unitId ? views.get(cue.unitId) : undefined;
    if (!target) return;
    const hold = impactTiming.hitstopMs / speed;
    holds.set(target.unit.id, hold);
    if (cue.sourceId && views.has(cue.sourceId)) holds.set(cue.sourceId, hold);
    flashes.set(target.unit.id, Math.max(1, Math.round(impactTiming.flashFrames / speed)));
    if (reduceMotion) return;
    const { squashX, squashY } = impactTiming;
    animate(
      impactTiming.recoveryMs,
      (t) => {
        // 1.22 × 0.80 → 0.96 × 1.05（2/3 处）→ 1 × 1。
        const [x, y] =
          t < 2 / 3
            ? [squashX + (0.96 - squashX) * (t * 1.5), squashY + (1.05 - squashY) * (t * 1.5)]
            : [0.96 + 0.04 * ((t - 2 / 3) * 3), 1.05 - 0.05 * ((t - 2 / 3) * 3)];
        target.squash = { x, y };
        target.body.scale.set(x, y);
      },
      () => {
        target.squash = { x: 1, y: 1 };
        target.body.scale.set(1);
      },
    );
    if (cue.rhythm === 'heavy') {
      animate(
        impactTiming.shakeMs,
        (t) => {
          const angle = Math.random() * Math.PI * 2;
          const radius = impactTiming.shakePx * (1 - t);
          app.stage.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius);
        },
        () => app.stage.position.set(0, 0),
      );
    }
  }

  // 水墨特效，按原型的 SVG 造型在 100 × 100 画布里绘制；ink 为墨色，light 为亮边。
  const vfxStyle: Record<VfxId, { ink: number; light: number; ms: number }> = {
    slash: { ink: 0xa0e6c4, light: 0xfff5c8, ms: (8 / 24) * 1000 },
    magic: { ink: 0x5fdac5, light: 0xffdc89, ms: (12 / 24) * 1000 },
    crit: { ink: 0xf99a47, light: 0xfff5ae, ms: (10 / 30) * 1000 },
    buff: { ink: 0x82e9b0, light: 0xfff2b6, ms: (12 / 24) * 1000 },
  };
  const path = (d: string) => new GraphicsPath(d);

  function drawVfx(id: VfxId) {
    const { ink, light } = vfxStyle[id];
    const g = new Graphics();
    const shards: Container[] = [];
    switch (id) {
      case 'slash':
        g.path(path('M4 85Q25 28 96 13Q44 34 17 77Z')).fill(ink);
        g.path(path('M5 84Q38 26 98 13Q40 35 5 84Z')).fill(light);
        g.path(path('M23 83Q49 46 81 37M9 62l14-19')).stroke({ color: light, width: 2 });
        break;
      case 'magic':
        g.circle(50, 50, 43).stroke({ color: ink, width: 2 });
        g.circle(50, 50, 37).stroke({ color: ink, width: 2, alpha: 0.6 });
        g.path(path('m50 10 35 59H15Zm0 80L15 31h70Z')).stroke({ color: ink, width: 2 });
        g.path(
          path('m50 2 3 7-3 7-3-7Zm48 48-7 3-7-3 7-3ZM50 98l-3-7 3-7 3 7ZM2 50l7-3 7 3-7 3Z'),
        ).fill(light);
        g.circle(50, 50, 4).fill(light);
        break;
      case 'crit':
        g.path(
          path(
            'm48 3 8 33 22-21-11 26 31-4-27 18 18 19-30-9-5 31-11-30-26 18 13-26L2 53l29-10-12-25 24 19Z',
          ),
        ).fill(ink);
        g.path(path('m54 12 3 29 26-10-21 20 18 12-25-4-8 25-3-26-27 5 23-14-9-19 16 13Z')).fill(
          light,
        );
        g.circle(50, 50, 5).fill(0xffffff);
        for (const angle of [8, 67, 123, 186, 243, 307]) {
          const spoke = new Container();
          spoke.pivot.set(50, 50);
          spoke.position.set(50, 50);
          spoke.angle = angle;
          spoke.addChild(new Graphics().path(path('m49 26 1-9 2 9-2 4Z')).fill(light));
          shards.push(spoke);
        }
        break;
      case 'buff':
        g.path(
          path('m30 28 3 9 7 3-7 3-3 10-3-10-7-3 7-3Zm38-16 2 7 6 2-6 3-2 7-2-7-6-3 6-2Z'),
        ).fill(light);
        g.circle(53, 56, 2.6).circle(20, 65, 1.8).circle(75, 53, 1.4).fill(light);
        g.path(path('M27 90q-8-15 0-32m23 29q-5-19 4-44m16 33q8-14 5-27')).stroke({
          color: ink,
          width: 2.6,
          cap: 'round',
        });
        break;
    }
    const art = new Container();
    art.pivot.set(50, 50);
    art.addChild(g, ...shards);
    return { art, shards };
  }

  function burst(id: VfxId, unitId: string, sourceId?: string) {
    const view = views.get(unitId);
    if (!view) return;
    const scale = view.root.scale.y;
    const height = view.bodyHeight * scale;
    const size = Math.max(70, height * (id === 'crit' ? 1.5 : 1.25));
    // 外层负责位置与（法阵的）贴地压扁，内层负责旋转，对应原型 CSS 的 scale() rotate()。
    const ground = new Container();
    const { art, shards } = drawVfx(id);
    ground.addChild(art);
    const feet = id === 'magic';
    ground.position.set(view.home.x, view.home.y - (feet ? 1 : height * 0.55));
    // 刀光从出手者一侧划向目标。
    const source = sourceId ? views.get(sourceId) : undefined;
    const mirror = source && source.home.x > view.home.x ? -1 : 1;
    const unit = size / 100;
    effects.addChild(ground);
    const keyframe = (t: number) => {
      if (reduceMotion) {
        ground.scale.set(unit * mirror, feet ? unit * 0.38 : unit);
        art.alpha = 1 - t;
        return;
      }
      const peak = (at: number, from: number, to: number) =>
        t < at ? from + ((1 - from) * t) / at : to;
      switch (id) {
        case 'slash': {
          const k = ease(t);
          const s = t < 0.3 ? 0.65 + (1.08 - 0.65) * (t / 0.3) : 1.08 - 0.04 * k;
          ground.scale.set(unit * s * mirror, unit * s);
          art.angle = -18 + 26 * k;
          art.position.set((-7 + 16 * k) * mirror, 8 - 13 * k);
          art.alpha = t < 0.3 ? 0.85 + 0.5 * t : 1 - (t - 0.3) / 0.7;
          break;
        }
        case 'magic':
          ground.scale.set(unit * (0.55 + 0.55 * t), unit * (0.21 + 0.21 * t));
          art.angle = -35 + 100 * t;
          art.alpha = peak(0.32, 0.65, 1 - (t - 0.32) / 0.68);
          break;
        case 'crit': {
          const s =
            t < 0.32 ? 0.42 + (1.12 - 0.42) * (t / 0.32) : 1.12 + 0.12 * ((t - 0.32) / 0.68);
          ground.scale.set(unit * s);
          art.angle = t < 0.32 ? -16 + 14 * (t / 0.32) : -2 + 9 * ((t - 0.32) / 0.68);
          art.alpha = t < 0.32 ? 1 : 1 - (t - 0.32) / 0.68;
          for (const spoke of shards) spoke.children[0].y = 14 - 40 * ease(t);
          break;
        }
        case 'buff':
          ground.scale.set(unit * (0.83 + 0.25 * t));
          art.y = 14 - 42 * t;
          art.alpha = peak(0.28, 0.7, 1 - (t - 0.28) / 0.72);
          break;
      }
    };
    keyframe(0);
    animate(vfxStyle[id].ms, keyframe, () => ground.destroy(destroyOwned));
  }

  function retire(unitId: string) {
    const view = views.get(unitId);
    if (!view) return;
    view.dying = true;
    view.root.visible = true;
    const y = view.home.y;
    animate(
      620,
      (t) => {
        view.root.alpha = 1 - t;
        view.root.y = y + 14 * t;
      },
      () => {
        view.root.visible = false;
        view.root.y = y;
      },
    );
  }

  app.ticker.add((ticker) => {
    const ms = ticker.deltaMS * speed;
    clock += ticker.deltaMS / 1000;
    for (const [id, left] of [...holds]) {
      if (left > ticker.deltaMS) holds.set(id, left - ticker.deltaMS);
      else holds.delete(id);
    }
    // 闪白按实际绘制帧计数，高刷新率屏幕也只闪设定的帧数。
    for (const [id, left] of [...flashes]) {
      const view = views.get(id);
      if (!view) flashes.delete(id);
      else if (left > 0) {
        view.body.filters = [white];
        flashes.set(id, left - 1);
      } else {
        view.body.filters = [];
        flashes.delete(id);
      }
    }
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tween = tweens[i];
      if (tween.owner && holds.has(tween.owner)) continue;
      tween.elapsed += ms;
      const t = Math.min(1, tween.elapsed / tween.duration);
      tween.update(t);
      if (t === 1) {
        tweens.splice(i, 1);
        tween.done?.();
      }
    }
    if (reduceMotion) return;
    // 待机呼吸：轻微上下伸缩，各单位错开相位。
    for (const view of views.values()) {
      if (!view.unit.alive || holds.has(view.unit.id)) continue;
      const breath = Math.sin(clock * 2.4 + view.phase);
      view.body.scale.set(
        (1 + breath * 0.012) * view.squash.x,
        (1 - breath * 0.018) * view.squash.y,
      );
      for (const c of view.badge.children) c.y = -Math.abs(Math.sin(clock * 3)) * 4;
    }
  });

  function resize() {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    app.renderer.resize(w, h);
    drawBackdrop();
    layout();
  }
  const observer = new ResizeObserver(() => {
    if (app.screen.width !== host.clientWidth || app.screen.height !== host.clientHeight) resize();
  });
  observer.observe(host);
  resize();

  return {
    setStage(id) {
      stageId = id;
      for (const view of views.values()) view.root.destroy(destroyOwned);
      views.clear();
      for (const child of effects.removeChildren()) child.destroy(destroyOwned);
      tweens.length = 0;
      holds.clear();
      flashes.clear();
      app.stage.position.set(0, 0);
      marks = { targets: [] };
      drawBackdrop();
    },
    setSpeed(value) {
      speed = value;
    },
    render(next, event, playbackSpeed = 1) {
      speed = playbackSpeed;
      state = next;
      sync(next);
      if (!event) return;
      const cue = readCue(event, next);
      if (cue) {
        if (cue.rhythm !== 'accent') strike(cue);
        if (cue.vfx && cue.unitId) burst(cue.vfx, cue.unitId, cue.sourceId);
        cueHandler?.(cue);
      }
      switch (event.t) {
        case 'RoundStart':
          marks = { targets: [] };
          for (const view of views.values()) drawRing(view);
          banner(`第 ${event.round} 回合`);
          break;
        case 'ActionStart':
          marks = { targets: [], actorId: event.actorId };
          for (const view of views.values()) drawRing(view);
          lunge(event.actorId, 'targetId' in event.cmd ? event.cmd.targetId : undefined);
          break;
        case 'Death':
          retire(event.unitId);
          break;
        case 'BattleEnd':
          marks = { targets: [] };
          for (const view of views.values()) drawRing(view);
          banner(
            { player: '胜 利', enemy: '败 北', draw: '平 局' }[event.result],
            event.result === 'player' ? colors.teal : colors.vermilion,
          );
          break;
      }
      const marker = eventMarker(event);
      if (marker && event.t !== 'Death')
        float(marker.unitId, marker.text, marker.color, 'big' in marker && !!marker.big);
    },
    mark(targets, actorId) {
      marks = { targets, actorId };
      for (const view of views.values()) drawRing(view);
    },
    onPick(handler) {
      pick = handler;
    },
    onCue(handler) {
      cueHandler = handler;
    },
    destroy() {
      observer.disconnect();
      app.destroy({ removeView: true }, destroyOwned);
    },
  };
}
