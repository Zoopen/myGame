// 路径相对于 public。相同槽位按扩展名顺序选择第一个可解码的文件。
export const audioExtensions = ['wav', 'ogg', 'mp3'] as const
export const sheetExtensions = ['webp', 'png'] as const

export interface Voice {
  wave: 'sine' | 'triangle' | 'noise'
  hz?: number
  endHz?: number
  delay?: number
  attack?: number
  seconds: number
  gain: number
}
interface SoundAsset { path: string; voices: Voice[] }
export const soundAssets = {
  sfx_hit: { path: 'assets/audio/sfx_hit', voices: [
    { wave: 'noise', seconds: 0.012, gain: 0.55 },
    { wave: 'sine', hz: 220, endHz: 70, seconds: 0.14, gain: 0.80 },
  ] },
  sfx_crit: { path: 'assets/audio/sfx_crit', voices: [
    { wave: 'noise', seconds: 0.023, gain: 0.52 },
    { wave: 'sine', hz: 176, endHz: 46, seconds: 0.26, gain: 0.90 },
    { wave: 'triangle', hz: 1310, endHz: 1060, seconds: 0.16, gain: 0.19 },
    { wave: 'sine', hz: 2117, seconds: 0.24, gain: 0.12 },
  ] },
  sfx_magic: { path: 'assets/audio/sfx_magic', voices: [
    { wave: 'sine', hz: 330, endHz: 660, seconds: 0.20, attack: 0.018, gain: 0.56 },
    { wave: 'sine', hz: 825, delay: 0.05, seconds: 0.26, gain: 0.33 },
    { wave: 'sine', hz: 990, delay: 0.09, seconds: 0.29, gain: 0.22 },
  ] },
  sfx_heal: { path: 'assets/audio/sfx_heal', voices: [
    { wave: 'sine', hz: 392, seconds: 0.22, attack: 0.025, gain: 0.55 },
    { wave: 'sine', hz: 494, delay: 0.08, seconds: 0.24, attack: 0.025, gain: 0.48 },
    { wave: 'sine', hz: 587, delay: 0.16, seconds: 0.32, attack: 0.025, gain: 0.43 },
  ] },
  sfx_click: { path: 'assets/audio/sfx_click', voices: [
    { wave: 'triangle', hz: 840, endHz: 540, seconds: 0.068, gain: 0.48 },
    { wave: 'sine', hz: 1711, seconds: 0.09, gain: 0.16 },
  ] },
  sfx_reroll: { path: 'assets/audio/sfx_reroll', voices: [
    { wave: 'sine', hz: 1050, seconds: 0.13, gain: 0.38 },
    { wave: 'triangle', hz: 1537, delay: 0.06, seconds: 0.15, gain: 0.30 },
    { wave: 'sine', hz: 1190, delay: 0.13, seconds: 0.25, gain: 0.42 },
  ] },
  sfx_success: { path: 'assets/audio/sfx_success', voices: [
    { wave: 'triangle', hz: 660, seconds: 0.18, gain: 0.38 },
    { wave: 'sine', hz: 880, delay: 0.08, seconds: 0.23, gain: 0.55 },
    { wave: 'sine', hz: 1320, delay: 0.16, seconds: 0.39, gain: 0.42 },
    { wave: 'sine', hz: 1980, delay: 0.16, seconds: 0.28, gain: 0.16 },
  ] },
} satisfies Record<string, SoundAsset>
export type SoundId = keyof typeof soundAssets

export const vfxAssets = {
  vfx_slash: { path: 'assets/vfx/vfx_slash', frames: 8, columns: 8, fps: 24, ink: '#a0e6c4', light: '#fff5c8' },
  vfx_magic: { path: 'assets/vfx/vfx_magic', frames: 12, columns: 4, fps: 24, ink: '#5fdac5', light: '#ffdc89' },
  vfx_crit:  { path: 'assets/vfx/vfx_crit', frames: 10, columns: 5, fps: 30, ink: '#f99a47', light: '#fff5ae' },
  vfx_buff:  { path: 'assets/vfx/vfx_buff', frames: 12, columns: 6, fps: 24, ink: '#82e9b0', light: '#fff2b6' },
}
export type VfxId = keyof typeof vfxAssets

export const impactTiming = {
  hitstopMs: { single: 55, first: 40, second: 70 },
  flashFrames: 2,
  squashX: 1.22, squashY: 0.8, recoveryMs: 150,
  shakePx: 5, shakeMs: 200,
  followUpPitch: 1.10, criticalPitch: 0.85,
} as const

export const feedback = {
  button:   { sound: 'sfx_click',   vfx: 'vfx_buff',  rhythm: 'tap' },
  reroll:   { sound: 'sfx_reroll',  vfx: 'vfx_magic', rhythm: 'accent' },
  success:  { sound: 'sfx_success', vfx: 'vfx_crit',  rhythm: 'accent' },
  physical: { sound: 'sfx_hit',     vfx: 'vfx_slash', rhythm: 'impact' },
  magic:    { sound: 'sfx_magic',   vfx: 'vfx_magic', rhythm: 'impact' },
  critical: { sound: 'sfx_crit',    vfx: 'vfx_crit',  rhythm: 'heavy' },
  boss:     { sound: 'sfx_hit',     vfx: 'vfx_slash', rhythm: 'heavy' },
  shellGuard: { sound: 'sfx_hit',   vfx: 'vfx_buff', rhythm: 'impact' },
  shellBreak: { sound: 'sfx_magic', vfx: 'vfx_crit', rhythm: 'heavy' },
  cast:     { sound: 'sfx_magic',   vfx: 'vfx_magic', rhythm: 'accent' },
  heal:     { sound: 'sfx_heal',    vfx: 'vfx_buff',  rhythm: 'accent' },
} as const satisfies Record<string, { sound: SoundId; vfx: VfxId; rhythm: 'tap' | 'accent' | 'impact' | 'heavy' }>
export type FeedbackId = keyof typeof feedback

export const shellFeedback = {
  resist: 'shellGuard', break: 'shellBreak', weak: 'physical',
} as const satisfies Record<import('./battleMoves').ShellEffect, FeedbackId>

// 核心只声明招式性质；新增招式键时，类型检查会要求补上表现绑定。
export const moveFeedback = {
  physical: 'physical', shell: 'physical', reflect: 'physical', counter: 'physical',
  pursuit: 'physical', magic: 'magic', boss: 'boss',
} as const satisfies Record<import('./battleMoves').HitMove, FeedbackId>

export const interactionFeedback = {
  press: 'button', greet: 'heal', wash: 'reroll', washMutation: 'success',
  install: 'success', preset: 'success', charmWear: 'heal', reforge: 'reroll',
  reforgeDual: 'success', recruit: 'success', redeem: 'success',
} as const satisfies Record<string, FeedbackId>
