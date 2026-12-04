import { Application, Container, Graphics, Text } from 'pixi.js';
import type { BattleState, RoundEvent, Side, Slot, Unit } from '@wanlinglu/battle-core';
import type { Tables } from '@wanlinglu/data';
import { statusName } from './event-text.ts';

const palette = {
  player: { face: 0x416e61, top: 0x84a391, edge: 0x2e5048 },
  enemy: { face: 0xad604b, top: 0xd49477, edge: 0x804739 },
};
const paper = 0xf9f3e3;
const mapInk = 0x8e8367;
const serif = ['Songti SC', 'STSong', 'Noto Serif CJK SC', 'serif'];
const slots = [0, 1, 2, 3, 4] as const;
const destroyOwned = { children: true, context: true, style: true };

export function slotPosition(side: Side, slot: Slot, width: number, height: number) {
  const column = slot < 3 ? 0.315 : 0.119;
  const row = [0.21, 0.77, 0.49, 0.35, 0.63][slot];
  return { x: width * (side === 'player' ? column : 1 - column), y: height * row };
}

export function pieceScale(width: number, height: number) {
  return Math.min(1.28, width / 410, height / 345);
}

export function eventMarker(event: RoundEvent) {
  switch (event.t) {
    case 'Damage':
      if (!event.amount && event.absorbed)
        return { unitId: event.targetId, text: '护盾 ' + event.absorbed, color: 0x856928 };
      return {
        unitId: event.targetId,
        text: (event.crit ? '暴击 ' : '') + '−' + event.amount,
        color: 0xa14430,
      };
    case 'Heal':
      return { unitId: event.targetId, text: '+' + event.amount, color: 0x347352 };
    case 'Death':
      return { unitId: event.unitId, text: '退场', color: 0x615c51 };
    case 'StatusApplied':
      return { unitId: event.targetId, text: statusName(event.status), color: 0x88672a };
    case 'StatusResisted':
      return { unitId: event.targetId, text: '抵抗', color: 0x88672a };
    default:
      return undefined;
  }
}

function drawMap(g: Graphics, w: number, h: number) {
  g.clear();
  // 两角的等高线和阵眼均为程序绘制，不依赖外部地图素材。
  for (const opposite of [false, true]) {
    const x = (n: number) => (opposite ? 1 - n : n) * w;
    const y = (n: number) => (opposite ? 1 - n : n) * h;
    for (let i = 0; i < 10; i++) {
      const d = i * 0.019;
      g.moveTo(x(-0.02), y(0.31 + d))
        .bezierCurveTo(x(0.07 + d), y(0.26 + d), x(0.04 + d), y(0.07 + d), x(0.12 + d), y(0.09 + d))
        .bezierCurveTo(x(0.19 + d), y(0.14 + d), x(0.19 + d), y(0.02 + d), x(0.29 + d), y(-0.04))
        .stroke({
          color: mapInk,
          alpha: i % 3 === 0 ? 0.23 : 0.12,
          width: i % 3 === 0 ? 1.2 : 0.8,
        });
    }
  }

  const cx = w / 2;
  const cy = h * 0.49;
  const r = Math.min(w * 0.062, h * 0.112);
  for (let x = cx % 24; x < w; x += 24) {
    for (let y = cy % 24; y < h; y += 24) g.circle(x, y, 0.7);
  }
  g.fill({ color: mapInk, alpha: 0.3 });
  for (let y = 10; y < h - 8; y += 9) g.moveTo(cx, y).lineTo(cx, Math.min(y + 3, h - 8));
  g.stroke({ color: mapInk, width: 1, alpha: 0.33 });
  g.circle(cx, cy, r)
    .fill(paper)
    .stroke({ color: mapInk, width: 1, alpha: 0.34 })
    .circle(cx, cy, r * 0.8)
    .stroke({ color: mapInk, width: 0.8, alpha: 0.4 })
    .poly([
      cx,
      cy - r * 0.64,
      cx + r * 0.2,
      cy - r * 0.17,
      cx + r * 0.57,
      cy,
      cx + r * 0.15,
      cy + r * 0.16,
      cx,
      cy + r * 0.64,
      cx - r * 0.15,
      cy + r * 0.16,
      cx - r * 0.57,
      cy,
      cx - r * 0.2,
      cy - r * 0.17,
    ])
    .stroke({ color: mapInk, width: 1.2, alpha: 0.68 })
    .poly([cx, cy - r * 0.39, cx + r * 0.105, cy, cx, cy + r * 0.39, cx - r * 0.105, cy])
    .fill({ color: mapInk, alpha: 0.62 });

  for (const side of ['player', 'enemy'] as const) {
    for (const slot of slots) {
      const { x, y } = slotPosition(side, slot, w, h);
      const rx = Math.min(31, w * 0.048);
      g.ellipse(x, y + 7, rx, rx * 0.39).stroke({ color: mapInk, alpha: 0.35, width: 0.9 });
      g.circle(x, y + 7, 1.6).fill({ color: mapInk, alpha: 0.36 });
    }
  }
}

function label(parent: Container, value: string, y: number, size: number, fill: number) {
  const text = new Text({
    text: value,
    style: { fontFamily: serif, fontSize: size, fontWeight: '600', fill },
  });
  text.anchor.set(0.5);
  text.y = y;
  parent.addChild(text);
  return text;
}

// 棋面与底座共用一套坐标，缩放时保留字与血条的相对位置。
function drawUnit(unit: Unit, name: string, active: boolean) {
  const view = new Container();
  const stone = new Graphics();
  view.addChild(stone);
  const color = palette[unit.side];
  const direction = unit.side === 'player' ? 1 : -1;
  if (active) stone.ellipse(0, 11, 35, 14).stroke({ color: color.face, width: 2, alpha: 0.86 });
  stone.ellipse(0, 13, 30, 10).fill({ color: color.edge, alpha: 0.17 });
  // 刻字方印：顶面、朝向敌阵的侧面及正面。
  stone.poly([-20, -21, -13, -28, 20, -28, 24, -23, 16, -17, -18, -17]).fill(color.top);
  stone.poly([17, -18, 24, -23, 24, 9, 17, 15]).fill(color.edge);
  stone.roundRect(-21, -21, 40, 38, 5).fill(color.face);
  stone.roundRect(-17, -17, 32, 30, 3).stroke({ color: paper, width: 0.9, alpha: 0.6 });
  stone.scale.x = direction;
  label(view, name.slice(-1), -1, 21, paper);

  label(view, name, 31, 14, 0x3d4037);
  const meter = new Graphics();
  meter.roundRect(-21, 43, 42, 3, 1.5).fill({ color: color.edge, alpha: 0.18 });
  if (unit.hp > 0)
    meter.roundRect(-21, 43, (42 * unit.hp) / unit.stats.maxHp, 3, 1.5).fill(color.face);
  view.addChild(meter);

  unit.statuses.forEach((s, index) => {
    const icon = new Container();
    icon.x = (index - (unit.statuses.length - 1) / 2) * 19;
    icon.y = -36;
    view.addChild(icon);
    icon.addChild(
      new Graphics().roundRect(-9, -8, 18, 16, 3).fill(s.id === 'burn' ? 0x994b35 : 0x686142),
    );
    const name = statusName(s.id);
    label(icon, name[0] + (s.stacks > 1 ? s.stacks : ''), 0, s.stacks > 1 ? 9 : 11, paper);
  });
  return view;
}

function clearLayer(layer: Container) {
  for (const item of layer.removeChildren()) item.destroy(destroyOwned);
}

export async function createBattlefield(host: HTMLElement, tables: Tables) {
  const app = new Application();
  await app.init({
    width: Math.max(1, host.clientWidth),
    height: Math.max(1, host.clientHeight),
    resolution: Math.min(2, window.devicePixelRatio || 1),
    autoDensity: true,
    antialias: true,
    backgroundAlpha: 0,
    autoStart: false,
    preference: ['webgl', 'canvas'],
  });
  app.canvas.setAttribute('role', 'img');
  app.canvas.setAttribute('aria-label', '双方阵位');
  host.appendChild(app.canvas);
  const map = new Graphics();
  const pieces = new Container();
  const effects = new Container();
  app.stage.addChild(map, pieces, effects);
  const names = new Map(tables.species.map((s) => [s.id, s.name]));
  let state: BattleState | undefined;
  let active: string | undefined;
  let speed = 1;
  const animations: {
    view: Container;
    startY: number;
    travel: number;
    duration: number;
    elapsed: number;
  }[] = [];

  function scale() {
    return pieceScale(app.screen.width, app.screen.height);
  }

  function drawPieces() {
    clearLayer(pieces);
    if (!state) return;
    const { width, height } = app.screen;
    for (const unit of state.units) {
      if (!unit.alive) continue;
      const view = drawUnit(unit, names.get(unit.species) ?? unit.species, active === unit.id);
      const { x, y } = slotPosition(unit.side, unit.slot, width, height);
      view.position.set(x, y);
      view.scale.set(scale());
      pieces.addChild(view);
    }
  }

  function clearEffects() {
    animations.length = 0;
    clearLayer(effects);
    app.stop();
  }

  app.ticker.add((ticker) => {
    for (let i = animations.length - 1; i >= 0; i--) {
      const frame = animations[i];
      frame.elapsed += ticker.deltaMS * speed;
      const t = Math.min(1, frame.elapsed / frame.duration);
      frame.view.y = frame.startY + t * frame.travel;
      frame.view.alpha = Math.min(1, (1 - t) * 2);
      if (t === 1) {
        frame.view.destroy(destroyOwned);
        animations.splice(i, 1);
      }
    }
    if (!animations.length) app.stop();
  });
  function resize() {
    const w = Math.max(1, host.clientWidth);
    const h = Math.max(1, host.clientHeight);
    app.renderer.resize(w, h);
    drawMap(map, w, h);
    clearEffects();
    drawPieces();
    app.render();
  }
  resize();
  const observer = new ResizeObserver(() => {
    if (app.screen.width !== host.clientWidth || app.screen.height !== host.clientHeight) resize();
  });
  observer.observe(host);

  return {
    setSpeed(value: 1 | 2) {
      speed = value;
    },
    render(next: BattleState, event?: RoundEvent, playbackSpeed: 1 | 2 = 1) {
      speed = playbackSpeed;
      state = next;
      if (
        event?.t === 'MpChange' ||
        event?.t === 'CooldownChange' ||
        event?.t === 'StatusDurationChanged'
      )
        return;
      if (!event || event.t === 'RoundEnd' || event.t === 'RoundStart') active = undefined;
      if (event?.t === 'ActionStart') active = event.actorId;
      drawPieces();
      if (!event) clearEffects();
      const marker = event && eventMarker(event);
      const unit = marker && state.units.find((u) => u.id === marker.unitId);
      if (marker && unit) {
        const point = slotPosition(unit.side, unit.slot, app.screen.width, app.screen.height);
        if (event?.t === 'Death') {
          const retiring = drawUnit(unit, names.get(unit.species) ?? unit.species, false);
          retiring.position.set(point.x, point.y);
          retiring.scale.set(scale());
          effects.addChild(retiring);
          animations.push({
            view: retiring,
            startY: point.y,
            travel: 9,
            duration: 420,
            elapsed: 0,
          });
        }
        const startY = point.y - scale() * 54;
        const text = label(effects, marker.text, startY, Math.max(15, 19 * scale()), marker.color);
        text.style.stroke = { color: paper, width: 3 };
        text.x = point.x;
        animations.push({ view: text, startY, travel: -16, duration: 560, elapsed: 0 });
        app.start();
      }
      app.render();
    },
    destroy() {
      observer.disconnect();
      clearEffects();
      app.destroy({ removeView: true }, destroyOwned);
    },
  };
}
