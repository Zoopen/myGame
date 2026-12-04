import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBattle, resolveRound } from '@wanlinglu/battle-core';
import type { BattleState, RoundEvent } from '@wanlinglu/battle-core';
import { createStageSetup, loadTables } from '@wanlinglu/data';
import { RoundPlayback } from '../src/playback.ts';

const initial = createBattle(createStageSetup(loadTables(), '1-1'), 42);
const first = resolveRound(initial, [], { autoBattle: true });
const second = resolveRound(first.state, [], { autoBattle: true });

describe('T10 / 架构 §5 事件播放', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] }));
  afterEach(() => vi.useRealTimers());

  it('按日志顺序派发中途状态，最后同步核心终态', async () => {
    const callbacks = {
      onEvent: vi.fn<(event: RoundEvent, state: BattleState) => void>(),
      onFinish: vi.fn(),
    };
    const playback = new RoundPlayback(callbacks);
    const finished = playback.play(initial, first);
    expect(callbacks.onFinish).not.toHaveBeenCalled();
    vi.runAllTimers();
    await finished;
    expect(callbacks.onEvent.mock.calls.map(([event]) => event)).toEqual(first.events);
    for (const [event, state] of callbacks.onEvent.mock.calls) {
      if (event.t === 'Damage')
        expect(state.units.find((u) => u.id === event.targetId)?.hp).toBe(event.hpAfter);
    }
    expect(callbacks.onFinish).toHaveBeenCalledExactlyOnceWith(first.state);
  });

  it('播放中切换 2 倍速，仅将当前步骤剩余的等待时间减半', async () => {
    const timestamps: number[] = [];
    const playback = new RoundPlayback({
      onEvent: () => timestamps.push(performance.now()),
      onFinish: vi.fn(),
    });
    const normal = playback.play(initial, first);
    vi.runAllTimers();
    await normal;
    const interval = timestamps[1] - timestamps[0];
    expect(interval).toBeGreaterThan(0);
    timestamps.length = 0;
    const fast = playback.play(initial, first);
    vi.advanceTimersByTime(interval / 2);
    playback.setSpeed(2);
    vi.runAllTimers();
    await fast;
    expect(timestamps[1] - timestamps[0]).toBe(interval * 0.75);
  });

  it('跳过只结束当前回合一次，清掉计时器，下一回合仍可完整播放', async () => {
    const callbacks = { onEvent: vi.fn(), onFinish: vi.fn() };
    const playback = new RoundPlayback(callbacks);
    const playing = playback.play(initial, first);
    vi.advanceTimersToNextTimer();
    const shown = callbacks.onEvent.mock.calls.length;
    expect(shown).toBeLessThan(first.events.length);
    playback.skip();
    playback.skip();
    await playing;
    expect(vi.getTimerCount()).toBe(0);
    expect(callbacks.onFinish).toHaveBeenCalledExactlyOnceWith(first.state);
    const next = playback.play(first.state, second);
    vi.runAllTimers();
    await next;
    expect(callbacks.onEvent.mock.calls.slice(shown).map(([event]) => event)).toEqual(
      second.events,
    );
    expect(callbacks.onFinish.mock.calls).toEqual([[first.state], [second.state]]);
  });
});
