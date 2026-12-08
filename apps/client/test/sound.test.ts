import { describe, expect, it } from 'vitest';
import {
  readSoundPreference,
  renderVoices,
  soundVoices,
  writeSoundPreference,
} from '../src/sound.ts';

describe('程序合成音效（移植自原型，见 docs/reference/game-01/docs/ASSETS_GUIDE.md）', () => {
  it('每个音效的长度等于最晚结束的声部，采样不爆音', () => {
    for (const voices of Object.values(soundVoices)) {
      const samples = renderVoices(voices, 44100, () => 0.5);
      const end = Math.max(...voices.map((v) => ('delay' in v ? v.delay : 0) + v.seconds));
      expect(samples.length).toBe(Math.ceil(44100 * end));
      const peak = samples.reduce((max, s) => Math.max(max, Math.abs(s)), 0);
      expect(peak).toBeGreaterThan(0.05);
      expect(peak).toBeLessThanOrEqual(1.5);
      // 结尾淡出，避免截断的咔哒声。
      expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.01);
    }
  });

  it('延迟声部从对应时刻开始', () => {
    const samples = renderVoices(
      [{ wave: 'sine', hz: 440, delay: 0.5, seconds: 0.1, gain: 1 }],
      1000,
    );
    expect(samples.slice(0, 500).every((s) => s === 0)).toBe(true);
    expect(samples.slice(500).some((s) => s !== 0)).toBe(true);
  });

  it('开关默认打开，记住关闭的选择；无法存储时不报错', () => {
    const data = new Map<string, string>();
    const store = {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
    };
    expect(readSoundPreference(store)).toBe(true);
    writeSoundPreference(store, false);
    expect(readSoundPreference(store)).toBe(false);
    writeSoundPreference(store, true);
    expect(readSoundPreference(store)).toBe(true);
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(readSoundPreference(broken)).toBe(true);
    expect(() => writeSoundPreference(broken, false)).not.toThrow();
    expect(readSoundPreference(undefined)).toBe(true);
  });
});
