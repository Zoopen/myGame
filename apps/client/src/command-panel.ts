import type { BattleState, Command, Unit } from '@wanlinglu/battle-core';
import type { Tables } from '@wanlinglu/data';
import type { ArtPack } from './art.ts';
import { getRoundChoices } from './commands.ts';

export function slotLabel(unit: Unit) {
  return unit.slot < 3 ? '前排' : '后排';
}

export interface CommandPanel {
  read(): Command[];
  // 点击战场单位：交给当前选中的角色，不合法时交给第一个能选它的角色。
  pick(unitId: string): void;
}

interface Hooks {
  onChange(targets: string[], actorId?: string): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function portrait(unit: Unit, tables: Tables, art: ArtPack) {
  const frame = el('span', 'portrait');
  const url = art.units.get(unit.species)?.url;
  if (url) {
    const img = el('img');
    img.src = url;
    img.alt = '';
    if (art.units.get(unit.species)?.facing === 'left') img.classList.add('flip');
    frame.append(img);
  } else {
    frame.textContent = tables.species.find((s) => s.id === unit.species)!.name.slice(0, 1);
    frame.dataset.element = unit.element;
  }
  return frame;
}

function meter(className: string, value: number, max: number) {
  const bar = el('span', 'meter ' + className);
  const fill = el('span');
  fill.style.width = `${max ? (100 * value) / max : 0}%`;
  bar.append(fill);
  return bar;
}

// 每张卡只持有本次指令阶段的合法选项。回合播放结束后，使用新状态重新建表。
export function renderCommandPanel(
  host: HTMLElement,
  state: BattleState,
  tables: Tables,
  art: ArtPack,
  hooks: Hooks,
): CommandPanel {
  host.replaceChildren();
  const name = (unit: Unit) => tables.species.find((s) => s.id === unit.species)!.name;
  let active = 0;
  const cards = getRoundChoices(state, tables).map(({ actor, actions }, index) => {
    const card = el('article', 'actor-card');
    const head = el('header', 'actor-head');
    const title = el('div', 'actor-title');
    title.append(el('strong', '', name(actor)));
    const vitals = el('div', 'actor-vitals');
    vitals.append(
      meter('hp', actor.hp, actor.stats.maxHp),
      el('small', '', `${actor.hp}/${actor.stats.maxHp}`),
      meter('mp', actor.mp, actor.stats.maxMp),
      el('small', '', `灵 ${actor.mp}`),
    );
    title.append(vitals);
    head.append(portrait(actor, tables, art), title);

    const actionRow = el('div', 'action-row');
    actionRow.setAttribute('role', 'group');
    actionRow.setAttribute('aria-label', name(actor) + '的招式');
    const targetRow = el('div', 'target-row');
    card.append(head, actionRow, targetRow);

    let selected = actions.find((a) => a.commands.length)!;
    let targetIndex = 0;
    const buttons = actions.map((action) => {
      const button = el('button', 'action');
      button.type = 'button';
      button.append(el('span', '', action.name));
      if (action.detail) button.append(el('small', '', action.detail));
      button.disabled = action.commands.length === 0;
      button.onclick = () => {
        selected = action;
        targetIndex = 0;
        active = index;
        refresh();
      };
      actionRow.append(button);
      return { action, button };
    });

    function targetOf(cmd: Command) {
      return 'targetId' in cmd ? cmd.targetId : undefined;
    }

    function showTargets() {
      targetRow.replaceChildren();
      const choosable = selected.commands.filter((cmd) => targetOf(cmd));
      if (
        !choosable.length ||
        (selected.commands.length === 1 && !targetOf(selected.commands[0]))
      ) {
        targetRow.append(
          el('span', 'target-caption', '目标'),
          el('span', 'fixed', selected.targetLabel),
        );
        return;
      }
      targetRow.append(el('span', 'target-caption', selected.targetLabel));
      selected.commands.forEach((cmd, i) => {
        const unit = state.units.find((u) => u.id === targetOf(cmd))!;
        const chip = el('button', 'target ' + unit.side);
        chip.type = 'button';
        chip.append(el('span', '', name(unit)), el('small', '', slotLabel(unit)));
        chip.setAttribute('aria-pressed', String(i === targetIndex));
        chip.onclick = () => {
          targetIndex = i;
          active = index;
          refresh();
        };
        targetRow.append(chip);
      });
    }

    return {
      card,
      actor,
      read: (): Command => selected.commands[Math.min(targetIndex, selected.commands.length - 1)],
      target: () => targetOf(selected.commands[targetIndex] ?? selected.commands[0]),
      render() {
        for (const { action, button } of buttons)
          button.setAttribute('aria-pressed', String(action === selected));
        showTargets();
        card.classList.toggle('active', index === active);
      },
      // 当前招式能选中该单位时改选它，返回是否成功。
      choose(unitId: string) {
        const i = selected.commands.findIndex((cmd) => targetOf(cmd) === unitId);
        if (i < 0) return false;
        targetIndex = i;
        active = index;
        return true;
      },
      focus() {
        active = index;
      },
    };
  });

  function refresh() {
    for (const card of cards) card.render();
    const targets = cards.map((c) => c.target()).filter((id): id is string => !!id);
    hooks.onChange(targets, cards[active]?.actor.id);
  }

  for (const [index, card] of cards.entries()) {
    card.card.addEventListener('focusin', () => {
      if (active === index) return;
      card.focus();
      refresh();
    });
    host.append(card.card);
  }
  if (!cards.length) host.append(el('p', 'auto-note', '本回合由队伍自行行动。'));
  refresh();

  return {
    read: () => cards.map((card) => card.read()),
    pick(unitId) {
      const order = [cards[active], ...cards.filter((_, i) => i !== active)];
      if (order.some((card) => card?.choose(unitId))) refresh();
    },
  };
}
