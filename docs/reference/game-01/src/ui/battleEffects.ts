import { game, s, ui } from './session'
import { findElement } from './dom'
import { impact, battleAccent } from './juiceController'
import { pos, meters, hud } from './battleView'
import type { Battle, BattleEvent, Impact } from '../core/game'

type Hit = Extract<BattleEvent, { kind: 'hit' }>
function flash(key: string, cls: string) {
  const el = findElement('#u-' + key + ' .bod')
  if (!el) return
  el.classList.remove('lungeA', 'lungeE')
  void el.offsetWidth
  el.classList.add(cls)
}
function floater(b: Battle, key: string, t: string, cls: string, dy: number) {
  const field = findElement('#field')
  if (!field) return
  const [x, y] = pos(key, b),
    el = document.createElement('span')
  el.className = 'fx ' + cls
  el.textContent = t
  el.style.left = x + '%'
  el.style.top = y - dy + '%'
  field.appendChild(el)
  el.addEventListener('animationend', () => el.remove(), { once: true })
}
export function log(t: string) {
  ui.logs.push(t)
  if (ui.logs.length > 150) ui.logs.shift()
  const line = findElement('#battle-msg')
  if (line) line.textContent = t
}
const waitBeat = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms / s.speed))
const shellLabels = { resist: '龟甲抵挡', break: '法术破甲', weak: '击中弱点' } as const
function hitText(b: Battle, t: Impact) {
  const effect = t.shellEffect ? shellLabels[t.shellEffect] + ' ' : ''
  return game.battleName(b, t.key) + ' ' + effect + (t.crit ? '必杀 ' : '') + '−' + t.n
}
function showImpact(b: Battle, t: Impact) {
  if (t.guarded) floater(b, t.key, '护主', 'cast', 30)
  if (t.shellEffect) floater(b, t.key, shellLabels[t.shellEffect], 'cast', 32)
  floater(b, t.key, (t.crit ? '必杀 ' : '') + '−' + t.n, t.crit ? 'crit' : '', 22)
}
async function playShellThrow(b: Battle, event: Hit, token: number) {
  const actor = findElement('#u-otter'),
    field = findElement('#field')
  if (!actor || !field) return
  const followUp = event.combo === 'second'
  if (followUp) await waitBeat(240)
  if (token !== ui.epoch) return
  floater(b, 'otter', followUp ? '连击 · 再抡' : event.label, 'cast', 27)
  flash('otter', 'lungeA')
  await waitBeat(170)
  if (token !== ui.epoch) return
  const shell = document.createElement('span')
  shell.className = 'shell-flight' + (s.pets.otter.mut ? ' pearl' : '')
  shell.setAttribute('aria-hidden', 'true')
  shell.innerHTML =
    '<svg viewBox="0 0 64 64"><path d="M29 56C25 50 7 39 6 29q-2-9 5-11-1-8 7-9 3-7 10-4 7-5 13 0 8-1 10 7 8 2 7 10 5 6-1 14L35 56Z" fill="var(--shell)" stroke="#875e36" stroke-width="2.6"/><g fill="none" stroke="#fff2bc" stroke-width="2.6" stroke-linecap="round"><path d="M30 48Q16 35 12 21m19 26Q22 28 20 12m12 34L29 8m5 39 7-38m-5 38 13-31m-11 33 16-21"/></g><circle cx="32" cy="53" r="5" fill="#fff2ce" stroke="#c2914f"/></svg>'
  field.appendChild(shell)
  actor.classList.add('casting')
  // The same shell visits the primary target, ricochets, and comes back to the paws.
  const hand = pos('otter', b),
    start = [hand[0] - 3, hand[1] - 12]
  let from = start
  async function flyTo(to: number[], duration: number, lift: number) {
    const point = (x: number, y: number) => ({ left: x + '%', top: y + '%' })
    const apex = point((from[0] + to[0]) / 2, (from[1] + to[1]) / 2 - lift)
    const animation = shell.animate([point(from[0], from[1]), apex, point(to[0], to[1])], {
      duration: duration / s.speed,
      easing: 'ease-in-out',
    })
    await animation.finished
    shell.style.left = to[0] + '%'
    shell.style.top = to[1] + '%'
    from = to
  }
  try {
    for (const [i, t] of event.targets.entries()) {
      const [x, y] = pos(t.key, b)
      await flyTo([x, y - 11], i ? 310 : 390, i ? 7 : 12)
      if (token !== ui.epoch) return
      game.applyEvent(b, { ...event, targets: [t] })
      impact(event, [t])
      showImpact(b, t)
      if (i) floater(b, t.key, '弹射', 'cast', 30)
      log(
        game.battleName(b, 'otter') +
          ' · ' +
          event.label +
          (i ? '弹射' : '') +
          '　' +
          hitText(b, t)
      )
      meters(b)
      hud(b)
    }
    await flyTo(start, 360, 9)
    if (token !== ui.epoch) return
    actor.classList.remove('casting')
    shell.remove()
    actor.classList.add('catching')
    await waitBeat(240)
  } finally {
    shell.remove()
    actor.classList.remove('casting', 'catching')
  }
}
export async function animate(b: Battle, e: BattleEvent, token: number) {
  if (e.kind === 'mana') {
    game.applyEvent(b, e)
    return
  }
  if (e.kind === 'hit' && e.source === 'otter' && e.move !== 'reflect') return playShellThrow(b, e, token)
  if (e.kind === 'hit' || e.kind === 'cast') {
    if (e.kind === 'hit' && e.combo === 'second') await waitBeat(220)
    if (token !== ui.epoch) return
    floater(b, e.source, e.label, 'cast', 27)
    if (e.kind === 'cast') battleAccent('cast', [e.source])
    flash(e.source, e.source[0] === 'e' ? 'lungeE' : 'lungeA')
    await waitBeat(220)
    if (token !== ui.epoch) return
  }
  game.applyEvent(b, e)
  if (e.kind === 'hit') {
    impact(e, e.targets)
    for (const t of e.targets) showImpact(b, t)
    log(
      game.battleName(b, e.source) +
        ' · ' +
        e.label +
        '　' +
        e.targets
          .map((t) => hitText(b, t))
          .join(' / ')
    )
  } else if (e.kind === 'heal') {
    battleAccent('heal', e.targets.map((t) => t.key))
    for (const t of e.targets) floater(b, t.key, e.label + ' +' + t.n, 'heal', 23)
    log(e.label + ' · ' + game.battleName(b, e.targets[0].key) + ' +' + e.targets[0].n)
  } else if (e.kind === 'cast') log('行云施放甘露术')
  meters(b)
  hud(b)
  await waitBeat(e.kind === 'hit' ? 550 : 360)
}
