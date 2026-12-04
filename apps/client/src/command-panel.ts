import type { BattleState, Command, Unit } from '@wanlinglu/battle-core';
import type { Tables } from '@wanlinglu/data';
import { getRoundChoices } from './commands.ts';

export function slotLabel(unit: Unit) {
  return `${unit.slot < 3 ? '前排' : '后排'} · ${unit.slot + 1} 号位`;
}

// 每行只持有本次指令阶段的合法选项。回合播放结束后，使用新状态重新建表。
export function renderCommandPanel(host: HTMLElement, state: BattleState, tables: Tables) {
  const template = document.querySelector<HTMLTemplateElement>('#order-template')!;
  host.replaceChildren();
  const reads = getRoundChoices(state, tables).map(({ actor, actions }) => {
    const row = template.content.firstElementChild!.cloneNode(true) as HTMLFieldSetElement;
    const name = tables.species.find((species) => species.id === actor.species)!.name;
    row.querySelector('.actor-name')!.textContent = name;
    row.querySelector('.actor-mp')!.textContent = `灵力 ${actor.mp}/${actor.stats.maxMp}`;
    const inputs = row.querySelector('.actions')!;
    const select = row.querySelector('select')!;
    select.setAttribute('aria-label', name + '的目标');
    const caption = row.querySelector('.target-label')!;
    const fixed = row.querySelector<HTMLElement>('.fixed-target')!;
    let selected = actions.find((action) => action.commands.length)!;

    function showTargets() {
      const previous = select.value;
      select.replaceChildren();
      for (const cmd of selected.commands) {
        if (!('targetId' in cmd) || !cmd.targetId) continue;
        const unit = state.units.find((u) => u.id === cmd.targetId)!;
        const species = tables.species.find((s) => s.id === unit.species)!;
        select.add(new Option(`${species.name} · ${slotLabel(unit)}`, unit.id));
      }
      select.hidden = select.options.length === 0;
      if (Array.from(select.options).some((o) => o.value === previous)) select.value = previous;
      caption.textContent = select.hidden ? '目标' : selected.targetLabel;
      fixed.hidden = !select.hidden;
      fixed.textContent = select.hidden ? selected.targetLabel : '';
    }

    for (const action of actions) {
      const label = document.createElement('label');
      label.className = 'action-choice';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'action-' + actor.id;
      radio.value = action.id;
      radio.checked = action === selected;
      radio.disabled = action.commands.length === 0;
      label.append(radio, action.name);
      if (action.detail) {
        const detail = document.createElement('small');
        detail.textContent = action.detail;
        label.append(detail);
      }
      radio.onchange = () => {
        selected = action;
        showTargets();
      };
      inputs.append(label);
    }
    showTargets();
    host.append(row);
    return (): Command => selected.commands[select.hidden ? 0 : select.selectedIndex];
  });
  if (!reads.length) host.textContent = '本回合由队伍自行行动。';
  return () => reads.map((read) => read());
}
