import type { BattleState, Command } from '@wanlinglu/battle-core';
import type { Tables } from '@wanlinglu/data';
import { getRoundChoices } from './commands.ts';

type Choices = ReturnType<typeof getRoundChoices>;
type Action = Choices[number]['actions'][number];

const targetOf = (cmd: Command) => ('targetId' in cmd ? cmd.targetId : undefined);

// 逐个角色下令：选招式 → 需要时选目标 → 下一个角色；全部下完即可出招。
// 只组织玩家输入，合法性全部来自 getRoundChoices（battle-core 的规则）。
export class OrderFlow {
  readonly choices: Choices;
  private readonly orders: Command[] = [];
  private pending?: Action;

  constructor(state: BattleState, tables: Tables) {
    this.choices = getRoundChoices(state, tables);
  }

  get index() {
    return this.orders.length;
  }

  get done() {
    return this.orders.length === this.choices.length;
  }

  get current() {
    return this.choices[this.orders.length];
  }

  // 正在等待选目标的招式。
  get awaiting() {
    return this.pending;
  }

  get commands(): readonly Command[] {
    return this.orders;
  }

  // 当前可点选的目标：已选招式的目标；未选招式时为普攻的目标（点敌人即普攻）。
  targets(): string[] {
    const action = this.pending ?? this.current?.actions.find((a) => a.id === 'basic_attack');
    return (action?.commands ?? []).map(targetOf).filter((id): id is string => !!id);
  }

  choose(actionId: string): boolean {
    const action = this.current?.actions.find((a) => a.id === actionId);
    if (!action || !action.commands.length) return false;
    const single = action.commands.length === 1 && !targetOf(action.commands[0]);
    if (single) {
      this.pending = undefined;
      this.orders.push(action.commands[0]);
    } else {
      this.pending = action;
    }
    return true;
  }

  pick(unitId: string): boolean {
    const action = this.pending ?? this.current?.actions.find((a) => a.id === 'basic_attack');
    const cmd = action?.commands.find((c) => targetOf(c) === unitId);
    if (!cmd) return false;
    this.pending = undefined;
    this.orders.push(cmd);
    return true;
  }

  // 先取消待选目标的招式，再撤回上一个角色的指令。
  back(): boolean {
    if (this.pending) {
      this.pending = undefined;
      return true;
    }
    if (!this.orders.length) return false;
    this.orders.pop();
    return true;
  }
}
