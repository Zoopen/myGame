import { replayFrames } from '@wanlinglu/battle-core';
import type { BattleState, RoundEvent } from '@wanlinglu/battle-core';

interface ResolvedRound {
  state: BattleState;
  events: readonly RoundEvent[];
}

interface PlaybackCallbacks {
  onEvent(event: RoundEvent, state: BattleState): void;
  onFinish(state: BattleState): void;
}

// 生命、状态和倒下表现留出阅读时间；冷却等记账事件仍按顺序同步到画面。
function holdTime(event: RoundEvent): number {
  switch (event.t) {
    case 'Damage':
    case 'Heal':
    case 'Death':
      return 560;
    case 'RoundStart':
    case 'ActionStart':
    case 'ActionFizzled':
    case 'ActionSkipped':
    case 'CommandFallback':
    case 'StatusResisted':
    case 'StatusApplied':
    case 'StatusExpired':
      return 320;
    default:
      return 0;
  }
}

export class RoundPlayback {
  private readonly callbacks: PlaybackCallbacks;
  private speed: 1 | 2 = 1;
  private finish?: () => void;
  private wait?: {
    timer: ReturnType<typeof setTimeout>;
    startedAt: number;
    remaining: number;
    advance: () => void;
  };

  constructor(callbacks: PlaybackCallbacks) {
    this.callbacks = callbacks;
  }

  private schedule(remaining: number, advance: () => void) {
    const timer = setTimeout(() => {
      this.wait = undefined;
      advance();
    }, remaining / this.speed);
    this.wait = { timer, startedAt: performance.now(), remaining, advance };
  }

  setSpeed(speed: 1 | 2) {
    if (speed === this.speed) return;
    const previous = this.speed;
    this.speed = speed;
    if (this.wait) {
      const { timer, startedAt, remaining, advance } = this.wait;
      clearTimeout(timer);
      this.schedule(Math.max(0, remaining - (performance.now() - startedAt) * previous), advance);
    }
  }

  skip() {
    this.finish?.();
  }

  async play(initial: BattleState, round: ResolvedRound): Promise<void> {
    if (this.finish) throw new Error('当前回合仍在播放');
    const frames = replayFrames(initial, round.events);
    let index = 0;
    return new Promise<void>((resolve, reject) => {
      const finish = () => {
        if (this.wait) clearTimeout(this.wait.timer);
        this.wait = undefined;
        this.finish = undefined;
        try {
          this.callbacks.onFinish(round.state);
          resolve();
        } catch (error) {
          reject(error);
        }
      };
      const advance = () => {
        try {
          while (index < round.events.length) {
            const event = round.events[index];
            this.callbacks.onEvent(event, frames[index]);
            index++;
            if (this.finish !== finish) return;
            const duration = holdTime(event);
            if (duration > 0) {
              this.schedule(duration, advance);
              return;
            }
          }
          finish();
        } catch (error) {
          this.finish = undefined;
          reject(error);
        }
      };
      this.finish = finish;
      advance();
    });
  }
}
