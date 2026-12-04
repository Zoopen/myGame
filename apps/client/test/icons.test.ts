import { describe, expect, it } from 'vitest';
import { loadTables } from '@wanlinglu/data';
import { actionIcon, elementColors, icons, iconSvg, statusIcon } from '../src/icons.ts';

const tables = loadTables();

describe('界面图标（代码绘制的矢量图）', () => {
  it('每个五行、每个状态、每个技能都有图标', () => {
    for (const element of ['fire', 'water', 'wood', 'metal', 'earth', 'none'] as const) {
      expect(icons[element]).toBeDefined();
      expect(elementColors[element]).toMatch(/^#[0-9a-f]{6}$/);
    }
    for (const status of tables.statuses) expect(icons[statusIcon(status.id)]).toBeDefined();
    for (const skill of tables.skills) expect(icons[actionIcon(skill.id, tables)]).toBeDefined();
    expect(actionIcon('defend', tables)).toBe('defend');
    expect(statusIcon('defending')).toBe('defend');
  });

  it('普攻是剑，治疗是水滴，其余技能用所属五行的图标', () => {
    expect(actionIcon('basic_attack', tables)).toBe('attack');
    expect(actionIcon('dew_spell', tables)).toBe('heal');
    expect(actionIcon('flame_claw', tables)).toBe('fire');
    expect(actionIcon('water_bullet', tables)).toBe('water');
    expect(actionIcon('zheng_knock', tables)).toBe('metal');
    // 无属性的攻击技能（扑咬）也用剑。
    expect(actionIcon('bite', tables)).toBe('attack');
  });

  it('SVG 只含路径与圆，不含文字或外部引用，颜色由参数决定', () => {
    for (const id of Object.keys(icons) as (keyof typeof icons)[]) {
      const svg = iconSvg(id, '#123456', 20);
      expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 24 24"/);
      expect(svg).toContain('width="20" height="20"');
      expect(svg).toContain('#123456');
      expect(svg).not.toMatch(/<text|<image|href=|<script|url\(/);
      const tags = [...svg.matchAll(/<(\w+)/g)].map((m) => m[1]);
      expect(new Set(tags.slice(1))).toSatisfy((set: Set<string>) =>
        [...set].every((tag) => ['path', 'circle'].includes(tag)),
      );
    }
  });

  it('同一图标的输出是确定的', () => {
    expect(iconSvg('fire', '#ffffff')).toBe(iconSvg('fire', '#ffffff'));
  });
});
