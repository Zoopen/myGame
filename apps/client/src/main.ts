import { resolveRound } from '@wanlinglu/battle-core';
import type { BattleState, Command, RoundEvent } from '@wanlinglu/battle-core';
import { loadTables } from '@wanlinglu/data';
import { loadArt } from './art.ts';
import { createBattlefield } from './battlefield.ts';
import { Campaign } from './campaign.ts';
import { renderCommandPanel } from './command-panel.ts';
import type { CommandPanel } from './command-panel.ts';
import { createDemo, demoStageId, resolveDemoRound } from './demo.ts';
import { describeEvent } from './event-text.ts';
import { bossTelegraphs } from './telegraph.ts';
import { RoundPlayback } from './playback.ts';
import { createSoundPlayer, mountSoundControls } from './sound.ts';

function element<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

const start = element<HTMLButtonElement>('start');
const skip = element<HTMLButtonElement>('skip');
const speedButton = element<HTMLButtonElement>('speed');
const phase = element('phase');
const log = element<HTMLOListElement>('log');
const orders = element('orders');
// 焦点移到操作栏的第一个按钮（键盘操作时不丢焦点）。
const focusOrders = () => orders.querySelector('button')?.focus({ preventScroll: true });
const auto = element<HTMLInputElement>('auto-battle');
const settlement = element('settlement');
const next = element<HTMLButtonElement>('next');
const retry = element<HTMLButtonElement>('retry');

function showError(error: unknown) {
  phase.textContent = '战场出错：' + (error instanceof Error ? error.message : String(error));
  console.error(error);
}

async function init() {
  const tables = loadTables();
  const demo = new URLSearchParams(location.search).get('mode') === 'demo';
  const campaign = new Campaign(tables);
  const names = new Map(tables.species.map((species) => [species.id, species.name]));
  element(demo ? 'demo-link' : 'battle-link').setAttribute('aria-current', 'page');
  const art = await loadArt();
  document.body.classList.toggle('has-art', art.units.size > 0);
  const field = await createBattlefield(element('board'), tables, art);
  const sound = createSoundPlayer();
  mountSoundControls(sound, element<HTMLButtonElement>('sound-toggle'));
  field.onCue((cue) => sound.play(cue.sound, cue.pitch));
  let state: BattleState;
  let initialSeed: number;
  let playing = false;
  let panel: CommandPanel | undefined;
  field.onPick((unitId) => {
    if (!playing && !orders.hidden) panel?.pick(unitId);
  });
  let speed: 1 | 2 = 1;
  let events: readonly RoundEvent[] = [];
  let shown = 0;

  function render(frame: BattleState, event?: RoundEvent) {
    field.render(frame, event, speed);
    element('round-number').textContent = String(Math.max(1, frame.round));
  }

  function record(event: RoundEvent, frame: BattleState) {
    const text = describeEvent(event, frame, tables);
    if (!text) return;
    const atEnd = log.scrollHeight - log.clientHeight - log.scrollTop <= 2;
    element('empty-log').hidden = true;
    log.hidden = false;
    const line = document.createElement('li');
    line.textContent = text;
    if (event.t === 'RoundStart' || event.t === 'BattleEnd') line.className = 'milestone';
    log.append(line);
    if (atEnd) log.scrollTop = log.scrollHeight;
    element('log-count').textContent = `${log.childElementCount} 条记录`;
  }

  const playback = new RoundPlayback({
    onEvent(event, frame) {
      shown++;
      render(frame, event);
      record(event, frame);
    },
    onFinish(final) {
      // 跳过只省略动画，战报仍保留本回合已结算的全部事件。
      for (; shown < events.length; shown++) record(events[shown], final);
      render(final);
    },
  });

  function planRound() {
    const threat = bossTelegraphs(state, tables)[0];
    element('round-number').textContent = String(state.round + 1);
    orders.hidden = false;
    phase.textContent = '请下令';
    panel = renderCommandPanel(orders, state, tables, art, {
      onTargets: (targets, actorId) => field.mark(targets, actorId),
      onSubmit: (commands) => void play(commands),
      hint: threat
        ? `${threat.name}正在蓄势，本回合会用${threat.skill}重击。防御可减半伤害。`
        : undefined,
    });
  }

  function showResult() {
    const result = state.result!;
    if (demo) {
      phase.textContent = { player: '我方获胜', enemy: '敌方获胜', draw: '平局' }[result];
      start.textContent = '重新演示';
      start.hidden = false;
      return;
    }
    element('controls').hidden = true;
    auto.disabled = true;
    const newlyUnlocked = campaign.finish(result);
    const title = element('result-title');
    title.textContent = campaign.complete
      ? '全部关卡已通关'
      : { player: '战斗胜利', enemy: '战斗失败', draw: '战斗平局' }[result];
    const survivors = (side: 'player' | 'enemy') => {
      const units = state.units.filter((u) => u.side === side);
      return `${units.filter((u) => u.alive).length}/${units.length}`;
    };
    element('result-rounds').textContent = `共 ${state.round} 回合`;
    element('result-player').textContent = `我方存活 ${survivors('player')}`;
    element('result-enemy').textContent = `敌方存活 ${survivors('enemy')}`;
    element('result-seed').textContent = `本场种子 ${initialSeed}`;
    if (newlyUnlocked.length) {
      element('result-unlock').textContent =
        '首通解锁：' + newlyUnlocked.map((id) => names.get(id)).join('、');
      element('unlocked-species').textContent =
        '已解锁异兽：' + campaign.unlockedSpecies.map((id) => names.get(id)).join('、');
      element('unlocked-species').hidden = false;
    }
    element('result-unlock').hidden = !newlyUnlocked.length;
    next.hidden = result !== 'player';
    next.textContent = campaign.nextStage ? '下一关 · ' + campaign.nextStage.id : '重新闯关';
    retry.classList.toggle('primary', next.hidden);
    settlement.dataset.result = result;
    settlement.hidden = false;
    title.focus({ preventScroll: true });
  }

  async function play(commands: Command[]) {
    if (playing || state.result) return;
    playing = true;
    const moveFocus = orders.contains(document.activeElement) || document.activeElement === start;
    orders.hidden = true;
    start.hidden = true;
    skip.hidden = false;
    if (moveFocus) skip.focus({ preventScroll: true });
    try {
      do {
        phase.textContent = auto.checked ? '自动战斗中' : '播放中';
        const round = demo
          ? resolveDemoRound(state)
          : resolveRound(state, commands, { autoBattle: auto.checked });
        events = round.events;
        shown = 0;
        await playback.play(state, round);
        state = round.state;
        commands = [];
      } while (!state.result && (demo || auto.checked));
      const restoreFocus = document.activeElement === skip;
      skip.hidden = true;
      if (state.result) showResult();
      else planRound();
      if (restoreFocus && !state.result) focusOrders();
      if (restoreFocus && demo) start.focus({ preventScroll: true });
    } catch (error) {
      skip.hidden = true;
      auto.disabled = true;
      orders.hidden = true;
      start.textContent = '重新开始';
      start.hidden = false;
      showError(error);
    } finally {
      playing = false;
    }
  }

  function reset(continueAuto = false) {
    const stage = demo ? tables.stages.find((row) => row.id === demoStageId)! : campaign.stage;
    state = demo
      ? createDemo(tables)
      : campaign.start(crypto.getRandomValues(new Uint32Array(1))[0]);
    initialSeed = state.rngState;
    document.title = `万灵录 · ${stage.name}`;
    element('stage-name').textContent = stage.name.replace('（首领）', '');
    element('stage-id').textContent = stage.id + (stage.name.includes('首领') ? ' · 首领' : '');
    field.setStage(stage.id);
    auto.checked = continueAuto;
    auto.disabled = demo;
    settlement.hidden = true;
    element('controls').hidden = false;
    start.hidden = !demo;
    log.replaceChildren();
    log.hidden = true;
    element('empty-log').hidden = false;
    element('log-count').textContent = '';
    render(state);
    if (demo) phase.textContent = '待开战';
    else if (continueAuto) void play([]);
    else planRound();
  }

  start.onclick = () => {
    if (playing) return;
    reset();
    if (demo) void play([]);
  };
  auto.onchange = () => {
    if (playing) phase.textContent = auto.checked ? '下回合自动战斗' : '下回合等待下令';
    else if (auto.checked) void play([]);
  };
  retry.onclick = () => {
    if (playing || !state.result) return;
    reset();
    focusOrders();
  };
  next.onclick = () => {
    const continueAuto = auto.checked && !campaign.complete;
    if (playing || !state.result || !campaign.advance()) return;
    reset(continueAuto);
    if (continueAuto) skip.focus({ preventScroll: true });
    else focusOrders();
  };
  skip.onclick = () => playback.skip();
  speedButton.onclick = () => {
    speed = speed === 1 ? 2 : 1;
    speedButton.setAttribute('aria-pressed', String(speed === 2));
    field.setSpeed(speed);
    playback.setSpeed(speed);
  };
  element('auto-control').hidden = demo;
  speedButton.disabled = false;
  reset();
}

void init().catch(showError);
