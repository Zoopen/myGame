import { feedback, impactTiming, interactionFeedback, moveFeedback, shellFeedback, type FeedbackId } from '../data/assetsManifest'
import type { HitEvent, Impact } from '../core/game'
import { playSound } from './soundManager'
import { playVfx } from './vfxPlayer'
import { s } from './session'

export function interfaceFeedback(action: keyof typeof interactionFeedback, anchor: HTMLElement) {
  const preset = feedback[interactionFeedback[action]]
  playSound(preset.sound)
  const rect = anchor.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  const tap = preset.rhythm === 'tap'
  playVfx(preset.vfx, anchor.closest('dialog[open]') ?? document.body, {
    x: rect.left + rect.width / 2 + 'px', y: rect.top + rect.height / 2 + 'px',
    width: (tap ? 30 : Math.min(128, Math.max(62, rect.width))) + 'px', fixed: true,
  }, tap ? 0.5 : 1)
}

// 独立的姿势层负责顿帧。血条、伤害字、闪白与挤压都有自己的时间线。
const holds = new WeakMap<HTMLElement, number>()
function holdPose(unit: HTMLElement, ms: number) {
  clearTimeout(holds.get(unit))
  unit.classList.add('hitstop')
  holds.set(unit, window.setTimeout(() => {
    unit.classList.remove('hitstop')
    holds.delete(unit)
  }, ms))
}

// 用实际绘制帧计数，120 Hz 屏幕也只闪两帧。连中时续接最新一击。
const flashes = new WeakMap<HTMLElement, number>()
function flashSprite(art: HTMLElement, beat: number) {
  const previous = flashes.get(art)
  if (previous !== undefined) cancelAnimationFrame(previous)
  let remaining = Math.max(1, Math.round(impactTiming.flashFrames * beat))
  function paint() {
    art.classList.toggle('hit-flash', remaining > 0)
    if (remaining-- > 0) flashes.set(art, requestAnimationFrame(paint))
    else flashes.delete(art)
  }
  flashes.set(art, requestAnimationFrame(paint))
}

function shake(field: HTMLElement, beat: number) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const steps = 10
  const frames = Array.from({ length: steps + 1 }, (_, i) => {
    const angle = Math.random() * Math.PI * 2
    const radius = impactTiming.shakePx * (1 - i / steps)
    return { translate: Math.cos(angle) * radius + 'px ' + Math.sin(angle) * radius + 'px' }
  })
  field.animate(frames, { duration: impactTiming.shakeMs * beat, easing: 'linear' })
}

function unitVfx(id: FeedbackId, unit: HTMLElement, field: HTMLElement, beat: number) {
  const fx = feedback[id].vfx
  const x = unit.style.left
  const y = parseFloat(unit.style.top) - (fx === 'vfx_magic' ? 1 : 12)
  playVfx(fx, field, { x, y: y + '%', width: fx === 'vfx_crit' ? '19%' : '16%' }, beat)
}

export function battleAccent(id: 'cast' | 'heal', keys: string[]) {
  const field = document.getElementById('field')
  if (!field) return
  playSound(feedback[id].sound)
  for (const key of keys) {
    const unit = document.getElementById('u-' + key)
    if (unit) unitVfx(id, unit, field, 1 / s.speed)
  }
}

export function impact(event: HitEvent, targets: Impact[]) {
  const field = document.getElementById('field')
  if (!field) return
  const beat = 1 / s.speed
  const duration = impactTiming.hitstopMs[event.combo ?? 'single'] * beat
  const actor = document.getElementById('u-' + event.source)
  if (actor) holdPose(actor, duration)
  const base = moveFeedback[event.move]
  const crit = targets.some((t) => t.crit)
  const targetFeedback = (target: Impact) => {
    if (target.shellEffect === 'break') return shellFeedback.break
    if (target.crit) return 'critical'
    return target.shellEffect ? shellFeedback[target.shellEffect] : base
  }
  const accent = targets.find((t) => t.shellEffect === 'break') ?? targets.find((t) => t.crit) ?? targets[0]
  const preset = feedback[targetFeedback(accent)]
  const pitch = (event.combo === 'second' ? impactTiming.followUpPitch : 1) * (crit ? impactTiming.criticalPitch : 1)
  playSound(preset.sound, pitch)
  if (preset.rhythm === 'heavy') shake(field, beat)
  for (const target of targets) {
    const unit = document.getElementById('u-' + target.key)
    if (!unit) continue
    holdPose(unit, duration)
    const art = unit.querySelector<HTMLElement>('.sprite')
    if (art) {
      flashSprite(art, beat)
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches)
        art.animate([
          { scale: impactTiming.squashX + ' ' + impactTiming.squashY },
          { offset: 0.66, scale: '0.96 1.05' }, { scale: '1 1' },
        ], { duration: impactTiming.recoveryMs * beat, easing: 'ease-out' })
    }
    unitVfx(targetFeedback(target), unit, field, beat)
  }
}
