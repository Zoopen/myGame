import {
  ENCOUNTERS,
  BOOK,
  BUILDS,
  CHARMS,
  SPEC,
  CHAPTER,
  STAGES,
  FOLIO,
  FORM_LIST,
  PRIZES,
  lastStage,
  otterStage,
  num,
  alive,
  bondLabel,
} from '../core/game'
import { game, s, ui, loadNote, resetSession } from './session'
import { findElement, $, icon, esc, save, modal, closeDialog, notify, wallet, soundButton, footer } from './dom'
import { drawBattle, keepStageVisible, paintUnits, hud } from './battleView'
import { animate, log } from './battleEffects'
import { syncSound } from './soundManager'
import { interfaceFeedback } from './juiceController'
import { inspectArt, otterMeeting, mushroomMeeting, drawAtlas } from './atlasView'
import { drawCare, bookNames } from './careView'
import type { BookId, Battle, Action } from '../core/game'

const navs = [
  ['battle', 'swords', '山野历练'],
  ['care', 'paw', '灵宠养成'],
  ['atlas', 'album', '山海图鉴'],
]
function draw() {
  document.documentElement.style.setProperty('--beat', String(1 / s.speed))
  $('#nav').innerHTML = navs
    .map(
      ([id, ic, name]) =>
        '<button data-act="nav" data-id="' +
        id +
        '" class="' +
        (ui.page === id ? 'sel' : '') +
        '" ' +
        (ui.page === id ? 'aria-current="page"' : '') +
        '>' +
        icon(ic) +
        name +
        '</button>'
    )
    .join('')
  const info =
    ui.page === 'battle'
      ? ['山野历练', '历练']
      : ui.page === 'care'
      ? ['灵宠养成', '育灵']
      : ['山海图鉴', '藏珍']
  const desc =
    ui.page === 'battle'
      ? ['第一章', '第二章', '第三章', '第四章'][Math.floor(ui.selected / 3)] +
        ' · ' +
        CHAPTER[Math.floor(ui.selected / 3)]
      : ui.page === 'care'
      ? '洗炼资质 · 研习兽诀'
      : '灵兽收集 · 神兽兑换'
  $('#heading').innerHTML =
    '<div class="heading"><div><div class="titleline"><h1>' +
    info[0] +
    '</h1><span class="stamp">' +
    info[1] +
    '</span></div><p>' +
    desc +
    '</p></div><div class="progress">' +
    icon(ui.page === 'battle' ? 'flag' : 'paw') +
    (ui.page === 'battle'
      ? '通关 <b>' + s.clears + ' / ' + STAGES.length + '</b>'
      : ui.page === 'care'
      ? '同行 <b>' + Object.keys(s.pets).length + ' / ' + Object.keys(SPEC).length + '</b>'
      : '形态 <b>' + Object.keys(s.forms).length + ' / ' + FORM_LIST.length + '</b>') +
    '</div></div>'
  wallet()
  soundButton()
  footer()
  if (ui.page === 'battle') drawBattle()
  else if (ui.page === 'care') drawCare()
  else drawAtlas()
}
function ready(i = ui.selected) {
  ui.epoch++
  ui.battle = null
  ui.finished = false
  ui.busy = false
  ui.logs = []
  ui.selected = i
}
function leaveBattle(next: string) {
  if (ui.battle && ui.battle.round && !ui.finished) {
    modal(
      '离开本场战斗？',
      '<p class="dialogtext">本场将从头开始，已领取的掉落和养成进度已保存。</p><div class="dialog-actions"><button class="soft" data-act="close">继续本场</button><button class="btn" data-act="confirmLeave" data-id="' +
        next +
        '">离开本场</button></div>'
    )
    return
  }
  go(next)
}
function go(next: string) {
  closeDialog()
  ready()
  if (next.startsWith('stage-')) {
    ui.selected = Number(next.slice(6))
    ui.page = 'battle'
  } else ui.page = next
  draw()
}
function settle(b: Battle, win: boolean) {
  ui.finished = true
  ui.busy = false
  const loot = win ? game.grant(b.i) : null
  if (loot) save()
  wallet()
  hud(b)
  const next =
    b.i < lastStage
      ? '<button class="btn" data-act="next">进入 ' + num(b.i + 1) + ' ›</button>'
      : '<button class="btn" data-act="retry">重游本关</button>'
  const quick =
    !win || b.i === 0 ? 'wash' : s.spirits >= 6 && !s.pets.deer ? 'atlas' : PRIZES[b.i] ? 'books' : 'wash'
  modal(
    win ? (b.i === lastStage ? '河灯埠头告捷' : b.i === 8 ? '望舒云岭告捷' : '战斗胜利') : '暂别战场',
    `<p class="dialogtext">${num(b.i)} · ${STAGES[b.i].name}　｜　第 ${b.round} 回合${
      win ? ' · ' + (loot?.first ? '首次通关' : '重游通关') : ''
    }</p>
 ${
   loot
     ? loot.items
         .map(
           (r) =>
             '<span class="reward-chip"><span class="item-icon">' +
             icon(r.id) +
             '</span>' +
             r.name +
             ' ×' +
             r.qty +
             '</span>'
         )
         .join('')
     : '<p>可以调整出战宠与兽诀，每次挑战会回满气血和法力。</p>'
 }
 <div class="dialog-actions"><button class="soft" data-act="quick" data-id="${quick}">${
      quick === 'wash' ? '去洗炼' : quick === 'atlas' ? '去领神兽' : '去打书'
    }</button>${win ? next : '<button class="btn" data-act="retry">再战本关</button>'}</div>
 ${
   win && loot?.first && CHARMS[b.i]
     ? '<button class="choice" data-act="quick" data-id="charms"><b>' +
       CHARMS[b.i]!.name +
       '</b><span>去佩戴 ›</span></button>'
     : ''
 }
 ${
   win && b.i === ENCOUNTERS.shroom.required - 1 && !s.pets.shroom
     ? '<button class="choice" data-act="encounterQuick"><b>山野奇遇 · ' +
       ENCOUNTERS.shroom.title +
       '</b><span>去看看 ›</span></button>'
     : ''
 }
 ${
   win
     ? '<div class="flex" style="margin-top:10px">' +
       [
         ['wash', '去洗炼'],
         ['books', '去打书'],
         ['atlas', '去领神兽'],
       ]
         .filter(([id]) => id !== quick)
         .map(
           ([id, text]) =>
             '<button class="link-btn" data-act="quick" data-id="' + id + '">' + text + ' ›</button>'
         )
         .join('') +
       '</div>'
     : ''
 }`
  )
}
async function fight(action: Action | 'auto' = 'slash', swapTo: string | null = null) {
  if (ui.busy || ui.page !== 'battle') return
  if (ui.finished || !ui.battle) {
    ready(ui.selected)
    ui.battle = game.newBattle(ui.selected)
    drawBattle()
  }
  const b = ui.battle!
  const token = ui.epoch
  ui.busy = true
  const plan = game.beginRound(b, action, swapTo)
  if (swapTo) {
    save()
    paintUnits(b)
    log('行云召唤了' + s.pets[swapTo].name)
  }
  hud(b)
  for (const event of plan.ev) {
    if (token !== ui.epoch) return
    await animate(b, event, token)
  }
  if (token !== ui.epoch) return
  const outcome = game.finishRound(b, plan)
  if (outcome === 'victory') return settle(b, true)
  if (outcome === 'defeat') return settle(b, false)
  ui.busy = false
  hud(b)
  if (s.auto && !$('#dialog').open) scheduleAuto()
}
let scheduleId = 0
function scheduleAuto() {
  const token = ui.epoch,
    seq = ++scheduleId
  setTimeout(() => {
    if (
      seq === scheduleId &&
      token === ui.epoch &&
      s.auto &&
      !ui.busy &&
      !ui.finished &&
      ui.page === 'battle' &&
      !$('#dialog').open
    )
      fight('auto')
  }, 350 / s.speed)
}
function goNext(retry: boolean) {
  closeDialog()
  ready(retry ? ui.selected : Math.min(lastStage, ui.selected + 1))
  draw()
  if (!retry && ui.selected === otterStage && !s.pets.otter) otterMeeting()
  else if (s.auto) fight('auto')
}
function quick(id: string) {
  closeDialog()
  const last = ui.selected
  ready(Math.min(lastStage, s.clears))
  if (id === 'atlas') {
    ui.page = 'atlas'
  } else {
    ui.page = 'care'
    ui.care = last === 0 || last === 1 ? 'fox' : s.active
    ui.tab = id
    ui.book = PRIZES[last] || 'combo'
    ui.slot = Math.max(0, s.pets[ui.care].slots.indexOf(null))
  }
  draw()
}
function statusAfterClose() {
  if (ui.page === 'battle' && ui.finished) {
    draw()
  } else if (ui.page === 'battle' && ui.battle && s.auto && !ui.busy) scheduleAuto()
}
$('#dialog').addEventListener('close', statusAfterClose)
function showSkills() {
  const b = (!ui.finished && ui.battle) || game.newBattle(ui.selected),
    h = b.party.hero
  modal(
    '主角技能',
    `<button class="choice" data-act="cast" data-id="slash"><span><b>斩击</b><small>单体物攻 · ${
      h.atk
    } 点伤害</small></span>无消耗</button><button class="choice" data-act="cast" data-id="heal" ${
      h.mp < 12 || !alive(h) ? 'disabled' : ''
    }><span><b>甘露术</b><small>为主角与出战宠各回复 33% 最大气血</small></span>12 法力</button><p class="subnote" style="margin-top:12px">自动时，主角或出战宠气血低于 40% 会施放甘露术。</p>`
  )
}
function showSummon() {
  const b = (!ui.finished && ui.battle) || game.newBattle(ui.selected)
  modal(
    '召唤灵宠',
    '<p class="dialogtext">' + (b.round ? '召唤占用行云本回合行动，新伙伴立即出招。'
      : '选择首发灵宠，行云首回合仍可出招。') + '</p>' +
      (b.tideShell ? '<p class="dialogtext">' + (b.tideShell === 'closed'
        ? '玄潭灵龟正在合甲，灵宠法术命中即可破甲。'
        : '龟甲已破，灵宠物攻伤害提高五成。') + '</p>' : '') +
      Object.entries(s.pets)
        .map(
          ([id, p]) =>
            '<button class="choice" data-act="swap" data-id="' +
            id +
            '" ' +
            (id === b.active || !alive(b.party[id]) || !alive(b.party.hero) ? 'disabled' : '') +
            '><span><b>' +
            esc(p.name) +
            '</b><small>' +
            SPEC[id].role +
            ' · 气血 ' +
            b.party[id].hp +
            '/' +
            b.party[id].max +
            '</small></span>' +
            (id === b.active ? '出战中' : '召唤') +
            '</button>'
        )
        .join('') +
      (Object.keys(s.pets).length === 1 ? '<p class="subnote">首通 1-3 后，青甲龟加入队伍。</p>' : '')
  )
}
document.addEventListener('click', (e) => {
  if (!(e.target instanceof Element)) return
  const el = e.target.closest<HTMLElement>('[data-act]')
  if (!el || el.hasAttribute('disabled')) return
  const a = el.dataset.act,
    id = el.dataset.id || '',
    idx = Number(el.dataset.idx)
  const p = s.pets[ui.care]
  if (a !== 'sound') {
    syncSound()
    interfaceFeedback('press', el)
  }
  switch (a) {
    case 'inspect':
      inspectArt(id, el.dataset.mut === '1')
      break
    case 'greet': {
      const entry = FOLIO[id],
        frame = findElement('.folio-frame')
      if (!entry || !frame) break
      $('.folio-line').textContent = entry.reply
      frame.classList.remove('respond')
      void frame.offsetWidth
      frame.classList.add('respond')
      interfaceFeedback('greet', frame)
      break
    }
    case 'otterStory':
      otterMeeting()
      break
    case 'otterMoor':
      otterMeeting(true)
      break
    case 'otterJoin':
      if (game.recruit('otter')) {
        save()
        draw()
        inspectArt('otter', false, true)
        interfaceFeedback('recruit', $('.folio-frame'))
        notify(ENCOUNTERS.otter.notice)
      }
      break
    case 'encounter':
      mushroomMeeting()
      break
    case 'encounterQuick':
      quick('atlas')
      mushroomMeeting()
      break
    case 'liftBag':
      mushroomMeeting(true)
      break
    case 'befriend':
      if (game.recruit('shroom')) {
        save()
        draw()
        inspectArt('shroom', false, true)
        interfaceFeedback('recruit', $('.folio-frame'))
        notify(ENCOUNTERS.shroom.notice)
      }
      break
    case 'joinDeploy':
      if (s.pets[id]) {
        closeDialog()
        game.deploy(id)
        save()
        if (id === 'otter') go('stage-' + otterStage)
        else draw()
        notify('已设为出战 · ' + s.pets[id].name)
      }
      break
    case 'nav':
      if (id !== ui.page) {
        if (ui.page === 'battle') leaveBattle(id)
        else go(id)
      }
      break
    case 'stage':
      if (idx <= s.clears && (idx !== ui.selected || ui.finished)) leaveBattle('stage-' + idx)
      break
    case 'confirmLeave':
      go(id)
      break
    case 'close':
      closeDialog()
      break
    case 'attack':
      fight('slash')
      break
    case 'skill':
      showSkills()
      break
    case 'cast':
      if (id !== 'heal' && id !== 'slash') break
      closeDialog()
      fight(id)
      break
    case 'summon':
      showSummon()
      break
    case 'swap':
      closeDialog()
      if (!ui.battle?.round || ui.finished) {
        const focus = !ui.finished ? ui.battle?.focus : undefined
        game.deploy(id)
        ready(ui.selected)
        ui.battle = game.newBattle(ui.selected)
        if (focus !== undefined) game.focus(ui.battle, focus)
        save()
        draw()
        notify('已召唤' + s.pets[id].name)
        if (s.auto) fight('auto')
      } else fight('swap', id)
      break
    case 'auto':
      game.setAuto(!ui.battle || !ui.battle.round || ui.finished || !s.auto)
      save()
      hud(ui.battle || game.newBattle(ui.selected))
      if (s.auto && !ui.busy) fight('auto')
      else if (!s.auto && ui.busy) notify('本回合结束后转为手动')
      break
    case 'speed':
      game.toggleSpeed()
      save()
      document.documentElement.style.setProperty('--beat', String(1 / s.speed))
      hud(ui.battle || game.newBattle(ui.selected))
      break
    case 'target': {
      const t = Number(el.dataset.key?.slice(1))
      if (!ui.battle && !ui.finished) {
        ui.battle = game.newBattle(ui.selected)
      }
      if (!ui.battle || ui.finished || !game.focus(ui.battle, t)) break
      for (const u of document.querySelectorAll('.unit.enemy'))
        u.classList.toggle('focus', u.id === 'u-e' + t)
      notify('目标 · ' + ui.battle.enemies[t].name)
      break
    }
    case 'logs':
      modal(
        '战斗记录',
        ui.logs.length
          ? '<ol class="logs">' + ui.logs.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ol>'
          : '<p class="dialogtext">出招后将在这里记录每一次命中与回复。</p>'
      )
      break
    case 'next':
      goNext(false)
      break
    case 'retry':
      goNext(true)
      break
    case 'quick':
      quick(id)
      break
    case 'pet':
      ui.care = id
      ui.slot = 0
      drawCare()
      break
    case 'tab':
      ui.tab = id
      drawCare()
      break
    case 'rename':
      modal(
        '为灵宠改名',
        '<label>灵宠名字<input id="newname" class="textinput" maxlength="12" value="' +
          esc(p.name) +
          '" autocomplete="off"></label><div class="dialog-actions"><button class="btn" data-act="saveName">保存名字</button></div>'
      )
      $('#newname').select()
      break
    case 'saveName': {
      const n = $('#newname').value.trim()
      if (!n) {
        $('#newname').focus()
        break
      }
      game.rename(ui.care, n)
      closeDialog()
      save()
      drawCare()
      break
    }
    case 'deploy':
      if (!s.pets[id]) break
      game.deploy(id)
      save()
      draw()
      notify('已设为出战 · ' + s.pets[id].name)
      break
    case 'wash':
      if (game.washRoll(ui.care)) {
        save()
        draw()
        interfaceFeedback('wash', $('.statbox.fresh .roll-art'))
        if (p.preview?.mut) {
          interfaceFeedback('washMutation', $('.statbox.fresh .roll-art'))
          notify('金光浮现 · 洗出变异形态')
        }
      }
      break
    case 'adopt':
    case 'keep':
      if (!p.preview) break
      const wash = game.finishWash(ui.care, a === 'adopt')
      if (a === 'adopt') {
        const learned = wash?.learned
        notify(learned ? '灵契点亮 · ' + bondLabel(ui.care, p.mut) : '已采用新结果')
      } else notify('已保留原结果')
      save()
      draw()
      break
    case 'preset':
      if (game.applyBuild(ui.care, id)) {
        save()
        drawCare()
        interfaceFeedback('preset', $('.slot.active'))
        notify('已套用' + BUILDS[id].name + '，换下的兽诀已返还')
      }
      break
    case 'charmWear': {
      const c = s.charms.find((x) => x.id === idx)
      if (!c) break
      const owner = c.owner === ui.care ? null : ui.care
      game.wearCharm(c, owner)
      save()
      drawCare()
      interfaceFeedback('charmWear', $('[data-act="charmWear"][data-idx="' + idx + '"]'))
      notify(owner ? '已佩戴' + CHARMS[c.id]!.name : '护符已收入匣中')
      break
    }
    case 'reforge': {
      const c = s.charms.find((x) => x.id === idx)
      if (c && game.reforge(c)) {
        save()
        drawCare()
        interfaceFeedback(c.skills.length === 2 ? 'reforgeDual' : 'reforge',
          $('[data-act="charmWear"][data-idx="' + idx + '"]').closest<HTMLElement>('.charm-row')!)
        notify(
          c.skills.length === 2
            ? '双纹相合 · ' + bookNames(c.skills)
            : '原技能保留，再铸最多 ' + (5 - c.rolls) + ' 次成双'
        )
      }
      break
    }
    case 'slot':
      ui.slot = idx
      drawCare()
      break
    case 'book':
      if (!(id in BOOK)) break
      ui.book = id as BookId
      drawCare()
      break
    case 'install': {
      const result = game.installBook(ui.care, ui.slot, ui.book)
      if (!result) break
      const { old } = result
      save()
      drawCare()
      interfaceFeedback('install', $('.slot.active'))
      notify('已研习《' + BOOK[ui.book].name + '》' + (old ? '，旧书已返还' : ''))
      break
    }
    case 'remove': {
      const old = game.removeBook(ui.care, ui.slot)
      if (old) {
        save()
        drawCare()
        notify('《' + BOOK[old].name + '》已返还背包')
      }
      break
    }
    case 'redeem':
      if (!game.redeem()) break
      save()
      draw()
      inspectArt('deer', false, true)
      interfaceFeedback('redeem', $('.folio-frame'))
      break
    case 'sound':
      game.toggleSound()
      syncSound()
      soundButton()
      interfaceFeedback('press', el)
      save()
      break
    case 'reset':
      modal(
        '重置本机存档？',
        '<p class="dialogtext">将清除本机这段旅程的灵宠、兽诀与关卡进度，从青竹小径重新开始。</p><div class="dialog-actions"><button class="soft" data-act="close">保留存档</button><button class="btn hot" data-act="doReset">确认重置</button></div>'
      )
      break
    case 'doReset':
      closeDialog()
      ready(0)
      resetSession()
      ui.care = 'fox'
      ui.page = 'battle'
      ui.tab = 'wash'
      ui.book = 'combo'
      ui.slot = 0
      save()
      draw()
      syncSound()
      notify('新的旅程已开启')
      break
  }
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target instanceof HTMLInputElement && e.target.id === 'newname')
    $('[data-act="saveName"]').click()
})
window.addEventListener('resize', keepStageVisible)
$('#dialog').addEventListener('click', (e) => {
  if (e.target === $('#dialog')) {
    const r = $('#dialog').getBoundingClientRect()
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
      closeDialog()
  }
})
draw()
if (loadNote) notify(loadNote)
