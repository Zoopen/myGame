import type { Tables } from '@wanlinglu/data';

// 界面图标：24×24 线条图标，全部由代码绘制（docs/art-bible.md 第 7 节）。
// 只用 path 与 circle，同一份 SVG 既能放进 DOM，也能交给 Pixi 的 Graphics.svg()。
// 每个图标是若干笔画；fill 为 true 的笔画用实心填充，其余为圆头描边。
type Stroke = { d: string; fill?: boolean } | { circle: [number, number, number]; fill?: boolean };

export const icons = {
  // 五行
  fire: [
    {
      d: 'M12 3c.6 3.6 6 5.4 6 11a6 6 0 0 1-12 0c0-2.6 1.4-4.4 2.6-5.6.2 2.2 1 3.4 2.2 3.6C10.6 9 11 6 12 3z',
    },
  ],
  water: [
    { d: 'M3 9.5c2-2 4-2 6 0s4 2 6 0 4-2 6 0' },
    { d: 'M3 14.5c2-2 4-2 6 0s4 2 6 0 4-2 6 0' },
    { d: 'M5 19.5c1.6-1.4 3.4-1.4 5 0' },
  ],
  wood: [{ d: 'M5 19C5 10.5 10.5 5 19 5c0 8.5-5.5 14-14 14z' }, { d: 'M5 19l9-9' }],
  metal: [{ d: 'M12 3l7 9-7 9-7-9z' }, { d: 'M5 12h14' }],
  earth: [{ d: 'M3 19l6-9 3.5 4.5L15.5 11 21 19z' }, { d: 'M8 19l2.5-3' }],
  none: [
    { d: 'M6.5 16.5a3 3 0 0 1 0-6 4.5 4.5 0 0 1 8.5-1.5 3.5 3.5 0 0 1 3 7.5z' },
    { d: 'M9 13.5a1.6 1.6 0 1 1 2-1.6' },
  ],
  // 行动
  attack: [{ d: 'M5 19L17 7' }, { d: 'M14 4h6v6' }, { d: 'M7.5 13.5l3 3' }, { d: 'M4 20l2-2' }],
  defend: [{ d: 'M12 3l7 3v5c0 5-3 8.2-7 10-4-1.8-7-5-7-10V6z' }, { d: 'M12 7v10' }],
  heal: [
    { d: 'M12 3c3 4.6 6 7.6 6 11.4a6 6 0 0 1-12 0C6 10.6 9 7.6 12 3z' },
    { d: 'M12 11.5v6M9 14.5h6' },
  ],
  // 状态
  stun: [
    { d: 'M4 13c0-2 3.6-3.5 8-3.5s8 1.5 8 3.5-3.6 3.5-8 3.5S4 15 4 13z' },
    { circle: [8, 7, 1.4], fill: true },
    { circle: [16.5, 5.5, 1.1], fill: true },
    { circle: [12, 19.5, 1.2], fill: true },
  ],
  tenacity: [{ d: 'M12 3l9 9-9 9-9-9z' }, { d: 'M12 8l4 4-4 4-4-4z' }],
  shield: [{ d: 'M12 3l8 4.5v9L12 21l-8-4.5v-9z' }, { d: 'M12 8l4 2.2v3.6L12 16l-4-2.2v-3.6z' }],
  spd_up: [{ d: 'M6 12.5l6-6 6 6' }, { d: 'M6 18.5l6-6 6 6' }],
} satisfies Record<string, Stroke[]>;

export type IconId = keyof typeof icons;
type Element = 'fire' | 'water' | 'wood' | 'metal' | 'earth' | 'none';

// 五行点缀色（docs/art-bible.md 第 2 节）。
export const elementColors: Record<Element, string> = {
  fire: '#e58a5b',
  water: '#76b5c4',
  wood: '#8cbf72',
  metal: '#d8c38a',
  earth: '#b8946a',
  none: '#5f9e86',
};

export function iconSvg(id: IconId, color: string, size = 24): string {
  const body = (icons[id] as Stroke[])
    .map((stroke) => {
      const paint = stroke.fill
        ? `fill="${color}"`
        : `fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`;
      return 'd' in stroke
        ? `<path d="${stroke.d}" ${paint}/>`
        : `<circle cx="${stroke.circle[0]}" cy="${stroke.circle[1]}" r="${stroke.circle[2]}" ${paint}/>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true">${body}</svg>`;
}

// 招式图标：普攻与无属性攻击是剑，防御是盾，治疗是水滴，其余技能用所属五行。
export function actionIcon(actionId: string, tables: Tables): IconId {
  if (actionId === 'defend') return 'defend';
  const skill = tables.skills.find((row) => row.id === actionId);
  if (!skill || skill.kind === 'heal') return skill ? 'heal' : 'attack';
  if (skill.element === 'none') return 'attack';
  return skill.element;
}

// 状态图标；defending 是防御姿态，不在状态表里。
export function statusIcon(statusId: string): IconId {
  if (statusId === 'defending') return 'defend';
  if (statusId === 'burn') return 'fire';
  return statusId in icons ? (statusId as IconId) : 'none';
}
