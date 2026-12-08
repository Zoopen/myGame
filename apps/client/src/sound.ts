// 程序合成音效，移植自原型《山海灵契》（docs/reference/game-01/src/ui/soundManager.ts）。
// 不需要任何音频文件；首次点击或按键后才创建 AudioContext，满足浏览器的自动播放限制。

export interface Voice {
  wave: 'sine' | 'triangle' | 'noise';
  hz?: number;
  endHz?: number;
  delay?: number;
  attack?: number;
  seconds: number;
  gain: number;
}

export const soundVoices = {
  // 普通物攻：12 ms 白噪声叠加 220 → 70 Hz 低音。
  sfx_hit: [
    { wave: 'noise', seconds: 0.012, gain: 0.55 },
    { wave: 'sine', hz: 220, endHz: 70, seconds: 0.14, gain: 0.8 },
  ],
  // 暴击：下潜低音、瞬态噪声与两层金属泛音。
  sfx_crit: [
    { wave: 'noise', seconds: 0.023, gain: 0.52 },
    { wave: 'sine', hz: 176, endHz: 46, seconds: 0.26, gain: 0.9 },
    { wave: 'triangle', hz: 1310, endHz: 1060, seconds: 0.16, gain: 0.19 },
    { wave: 'sine', hz: 2117, seconds: 0.24, gain: 0.12 },
  ],
  // 法术命中、施法起手：上滑正弦与和弦。
  sfx_magic: [
    { wave: 'sine', hz: 330, endHz: 660, seconds: 0.2, attack: 0.018, gain: 0.56 },
    { wave: 'sine', hz: 825, delay: 0.05, seconds: 0.26, gain: 0.33 },
    { wave: 'sine', hz: 990, delay: 0.09, seconds: 0.29, gain: 0.22 },
  ],
  // 回复：柔和的上行三音。
  sfx_heal: [
    { wave: 'sine', hz: 392, seconds: 0.22, attack: 0.025, gain: 0.55 },
    { wave: 'sine', hz: 494, delay: 0.08, seconds: 0.24, attack: 0.025, gain: 0.48 },
    { wave: 'sine', hz: 587, delay: 0.16, seconds: 0.32, attack: 0.025, gain: 0.43 },
  ],
  // 按钮：木质短敲叠玉石高音。
  sfx_click: [
    { wave: 'triangle', hz: 840, endHz: 540, seconds: 0.068, gain: 0.48 },
    { wave: 'sine', hz: 1711, seconds: 0.09, gain: 0.16 },
  ],
  // 洗练、打造：三次错开的铃音。
  sfx_reroll: [
    { wave: 'sine', hz: 1050, seconds: 0.13, gain: 0.38 },
    { wave: 'triangle', hz: 1537, delay: 0.06, seconds: 0.15, gain: 0.3 },
    { wave: 'sine', hz: 1190, delay: 0.13, seconds: 0.25, gain: 0.42 },
  ],
  // 胜利、揭晓、强化成功：清亮尾音。
  sfx_success: [
    { wave: 'triangle', hz: 660, seconds: 0.18, gain: 0.38 },
    { wave: 'sine', hz: 880, delay: 0.08, seconds: 0.23, gain: 0.55 },
    { wave: 'sine', hz: 1320, delay: 0.16, seconds: 0.39, gain: 0.42 },
    { wave: 'sine', hz: 1980, delay: 0.16, seconds: 0.28, gain: 0.16 },
  ],
} as const satisfies Record<string, readonly Voice[]>;
export type SoundId = keyof typeof soundVoices;

/** 把若干声部混成单声道采样。噪声来源可替换，便于测试。 */
export function renderVoices(
  voices: readonly Voice[],
  rate: number,
  noise: () => number = Math.random,
): Float32Array {
  const length = Math.ceil(rate * Math.max(...voices.map((v) => (v.delay ?? 0) + v.seconds)));
  const samples = new Float32Array(length);
  for (const v of voices) {
    const start = Math.round((v.delay ?? 0) * rate);
    const count = Math.min(Math.round(v.seconds * rate), length - start);
    const attack = (v.attack ?? 0.001) * rate;
    let phase = 0;
    let frequency = v.hz ?? 1;
    const glide = ((v.endHz ?? frequency) / frequency) ** (1 / count);
    for (let i = 0; i < count; i++) {
      const sine = Math.sin(phase);
      const sample =
        v.wave === 'noise'
          ? noise() * 2 - 1
          : v.wave === 'triangle'
            ? (2 * Math.asin(sine)) / Math.PI
            : sine;
      const envelope =
        Math.min(1, i / attack) * Math.exp((-4.2 * i) / count) * Math.min(1, (count - i) / 32);
      samples[start + i] += sample * envelope * v.gain;
      phase += (2 * Math.PI * frequency) / rate;
      frequency *= glide;
    }
  }
  return samples;
}

const storageKey = 'wanlinglu.sound';

type PreferenceStore = Pick<Storage, 'getItem' | 'setItem'>;

/** 音效开关默认打开；本机浏览器记住玩家的选择。 */
export function readSoundPreference(store: PreferenceStore | undefined): boolean {
  try {
    return store?.getItem(storageKey) !== 'off';
  } catch {
    return true;
  }
}

export function writeSoundPreference(store: PreferenceStore | undefined, on: boolean) {
  try {
    store?.setItem(storageKey, on ? 'on' : 'off');
  } catch {
    // 隐私模式等无法存储时，本次会话内仍然生效。
  }
}

export interface SoundPlayer {
  readonly enabled: boolean;
  setEnabled(on: boolean): void;
  play(id: SoundId, pitch?: number): void;
}

/** 顶栏的音效开关，以及页面上所有按钮的按下音。 */
export function mountSoundControls(player: SoundPlayer, toggle: HTMLButtonElement) {
  const paint = () => {
    toggle.setAttribute('aria-pressed', String(player.enabled));
    toggle.textContent = player.enabled ? '音效 开' : '音效 关';
  };
  paint();
  // 捕获阶段先于按钮自身的处理播放，关掉音效的那一下也有声音。
  document.addEventListener(
    'click',
    (event) => {
      const button = (event.target as Element | null)?.closest?.('button');
      if (button && !button.disabled) player.play('sfx_click');
    },
    { capture: true },
  );
  toggle.addEventListener('click', () => {
    player.setEnabled(!player.enabled);
    paint();
    player.play('sfx_click');
  });
}

function browserStorage() {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
}

export function createSoundPlayer(): SoundPlayer {
  const store = browserStorage();
  let enabled = readSoundPreference(store);
  let context: AudioContext | undefined;
  let output: GainNode | undefined;
  const buffers = new Map<SoundId, AudioBuffer>();
  const playing = new Set<AudioBufferSourceNode>();

  // 必须在真实的用户手势里创建或恢复 AudioContext。
  function unlock() {
    if (!enabled) return;
    try {
      if (!context) {
        context = new AudioContext();
        output = context.createGain();
        output.gain.value = 0.22;
        output.connect(context.destination);
      }
      if (context.state !== 'running') void context.resume().catch(() => {});
    } catch {
      // 浏览器不支持时只保留画面反馈。
    }
  }
  for (const type of ['pointerdown', 'keydown'] as const)
    document.addEventListener(type, unlock, { capture: true });

  return {
    get enabled() {
      return enabled;
    },
    setEnabled(on) {
      enabled = on;
      writeSoundPreference(store, on);
      if (on) unlock();
      else for (const voice of playing) voice.stop();
    },
    play(id, pitch = 1) {
      if (!enabled || !context || !output || context.state !== 'running') return;
      let buffer = buffers.get(id);
      if (!buffer) {
        const samples = renderVoices(soundVoices[id], context.sampleRate);
        buffer = context.createBuffer(1, samples.length, context.sampleRate);
        buffer.getChannelData(0).set(samples);
        buffers.set(id, buffer);
      }
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = pitch;
      source.connect(output);
      playing.add(source);
      source.onended = () => {
        playing.delete(source);
        source.disconnect();
      };
      source.start();
    },
  };
}
