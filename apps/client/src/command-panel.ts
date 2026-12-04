import type { BattleState, Command, Unit } from '@wanlinglu/battle-core';
import type { Tables } from '@wanlinglu/data';
import type { ArtPack } from './art.ts';
import { OrderFlow } from './order-flow.ts';
import { actionIcon, elementColors, iconSvg } from './icons.ts';
import type { IconId } from './icons.ts';

export function slotLabel(unit: Unit) {
  return unit.slot < 3 ? '前排' : '后排';
}

export interface CommandPanel {
  // 点击战场单位：选作当前角色的目标，未选招式时即普攻。
  pick(unitId: string): void;
}

interface Hooks {
  // 可点选的目标与当前下令的角色，用于在战场上画光圈。
  onTargets(targets: string[], actorId?: string): void;
  onSubmit(commands: Command[]): void;
  hint?: string;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// 图标都是代码生成的固定 SVG，不含任何外部输入。
function glyph(id: IconId, color: string, size: number, className = 'glyph') {
  const span = el('span', className);
  span.innerHTML = iconSvg(id, color, size);
  return span;
}

function portrait(unit: Unit, tables: Tables, art: ArtPack) {
  const frame = el('span', 'portrait');
  const unitArt = art.units.get(unit.species);
  if (unitArt) {
    const img = el('img');
    img.src = unitArt.url;
    img.alt = '';
    if (unitArt.facing === 'right') img.classList.add('flip');
    frame.append(img);
  } else {
    frame.textContent = tables.species.find((s) => s.id === unit.species)!.name.slice(0, 1);
    frame.dataset.element = unit.element;
  }
  const seal = glyph(unit.element, '#fffcf3', 12, 'element-seal');
  seal.style.background = elementColors[unit.element];
  const wrap = el('span', 'portrait-wrap');
  wrap.append(frame, seal);
  return wrap;
}

function meter(className: string, value: number, max: number) {
  const bar = el('span', 'meter ' + className);
  const fill = el('span');
  fill.style.width = `${max ? (100 * value) / max : 0}%`;
  bar.append(fill);
  return bar;
}

// 战斗界面内的操作栏：逐个角色下令，最后一个角色下完立即出招。
export function renderCommandPanel(
  host: HTMLElement,
  state: BattleState,
  tables: Tables,
  art: ArtPack,
  hooks: Hooks,
): CommandPanel {
  const flow = new OrderFlow(state, tables);
  const name = (unit: Unit) => tables.species.find((s) => s.id === unit.species)!.name;

  function draw() {
    host.replaceChildren();
    const current = flow.current;
    if (!current) {
      hooks.onTargets([]);
      if (flow.choices.length) hooks.onSubmit([...flow.commands]);
      else host.append(el('p', 'cmd-note', '本回合由队伍自行行动。'));
      return;
    }
    const { actor, actions } = current;
    const head = el('header', 'cmd-head');
    const title = el('div', 'cmd-title');
    title.append(
      el('strong', '', name(actor)),
      el('small', '', `下令 ${flow.index + 1}/${flow.choices.length}`),
    );
    const vitals = el('div', 'cmd-vitals');
    vitals.append(
      meter('hp', actor.hp, actor.stats.maxHp),
      meter('mp', actor.mp, actor.stats.maxMp),
    );
    title.append(vitals);
    head.append(portrait(actor, tables, art), title);
    host.append(head);

    const pending = flow.awaiting;
    const list = el('div', 'cmd-actions');
    list.setAttribute('role', 'group');
    list.setAttribute('aria-label', name(actor) + '的招式');
    for (const action of actions) {
      const button = el('button', 'cmd-action');
      button.type = 'button';
      button.append(
        glyph(actionIcon(action.id, tables), 'currentColor', 18),
        el('span', 'cmd-name', action.id === 'basic_attack' ? '攻击' : action.name),
      );
      if (action.detail) button.append(el('small', '', action.detail));
      button.disabled = action.commands.length === 0;
      button.setAttribute('aria-pressed', String(pending?.id === action.id));
      button.onclick = () => {
        if (flow.choose(action.id)) draw();
      };
      list.append(button);
    }
    host.append(list);

    // 目标也提供按钮，方便键盘操作和在小屏上点不准角色时使用。
    const prompt = el('div', 'cmd-targets');
    prompt.append(
      el('p', 'cmd-prompt', pending ? `选择「${pending.name}」的目标` : '点敌人即攻击'),
    );
    for (const id of flow.targets()) {
      const unit = state.units.find((u) => u.id === id)!;
      const chip = el('button', 'cmd-target ' + unit.side);
      chip.type = 'button';
      chip.append(el('span', '', name(unit)), el('small', '', slotLabel(unit)));
      chip.onclick = () => {
        if (flow.pick(id)) draw();
      };
      prompt.append(chip);
    }
    host.append(prompt);

    if (flow.index > 0 || pending) {
      const back = el('button', 'cmd-back', pending ? '取消' : '撤回上一步');
      back.type = 'button';
      back.onclick = () => {
        if (flow.back()) draw();
      };
      host.append(back);
    }
    if (hooks.hint) host.append(el('p', 'cmd-hint', hooks.hint));
    hooks.onTargets(flow.targets(), actor.id);
  }

  draw();
  return {
    pick(unitId) {
      if (flow.pick(unitId)) draw();
    },
  };
}
