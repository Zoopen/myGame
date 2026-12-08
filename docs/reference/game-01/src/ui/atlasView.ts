import {
  SPEC,
  STAGES,
  ENCOUNTERS,
  FOLIO,
  FORM_LIST,
  lastStage,
  otterStage,
  num,
  bondLabel,
} from '../core/game'
import { game, s, ui } from './session'
import { $, icon, art, esc, formName, sect, modal } from './dom'

function bondPanel() {
  const b = game.bondTotals()
  return `<section class="card bond-panel"><div class="phase-head"><h2 class="section-title">${icon(
    'album'
  )} 全队灵契</h2><small>已收录 ${Object.keys(s.forms).length} / ${FORM_LIST.length} 形态</small></div>
 <div class="bond-stats"><div><b>+${b.hp}%</b><small>全队气血</small></div><div><b>+${
    b.crit
  }%</b><small>暴击率</small></div><div><b>+${b.damage}%</b><small>主动攻击伤害</small></div><div><b>+${
    b.washes
  }</b><small>洗炼额外气血</small></div></div>
 <p class="subnote">已收录的形态永久点亮。每用 1 颗还童丹，主角与所有灵宠的气血上限再加 1。</p></section>`
}

export function drawAtlas() {
  const owned = !!s.pets.deer
  $(
    '#view'
  ).innerHTML = `<div class="layout atlasgrid">${bondPanel()}<section class="card shrine"><button class="shrine-art art-button" data-act="inspect" data-id="deer" aria-label="欣赏望舒灵鹿立绘">${art(
    'deer'
  )}<span class="inspect-mark">${icon(
    'album'
  )} 赏绘</span></button><div><span class="pill gold">神兽 · 群体法术</span><h2>${
    owned ? esc(s.pets.deer.name) : '望舒灵鹿'
  }</h2><p>鹿角凝月华，一击照群山。</p><b>招牌 · 月华流光</b><p>对所有存活敌人施法。装配《法连》后可再释放一次群法。</p>
 <div class="flex"><b>神兽之灵</b><span class="pill gold">${
   owned ? '已结契' : s.spirits + ' / 6'
 }</span></div><div class="gauge"><i style="width:${
    owned ? 100 : Math.min(100, (s.spirits / 6) * 100)
  }%"></i></div>
 <p class="subnote">${
   owned
     ? '可在灵宠养成中改名、装配兽诀。'
     : s.spirits >= 6
     ? '神兽之灵已集齐，可以结契。'
     : '下一灵 · 首通 ' + num(s.clears) + ' ' + STAGES[Math.min(s.clears, lastStage)].name
 }</p>
 ${
   owned
     ? '<button class="btn" data-act="deploy" data-id="deer" ' +
       (s.active === 'deer' ? 'disabled' : '') +
       '>' +
       (s.active === 'deer' ? '已出战' : '一键出战') +
       '</button>'
     : '<button class="btn hot" data-act="redeem" ' +
       (s.spirits < 6 ? 'disabled' : '') +
       '>' +
       icon('spirit') +
       '兑换神兽 · 6 灵</button>'
 }</div></section>
 <aside class="card album">${sect('album', '形态图鉴')}<div class="collection">${FORM_LIST.map(
    ([id, m]) => {
      const known = !!s.forms[id + (m ? 'Mut' : '')]
      return (
        '<button class="formtile ' +
        (known ? 'recorded' : 'unknown') +
        '" data-act="inspect" data-id="' +
        id +
        '" data-mut="' +
        Number(m) +
        '" aria-label="' +
        SPEC[id].name +
        ' · ' +
        (m ? '变异' : formName(id, { mut: false })) +
        '">' +
        art(id, m) +
        '<b>' +
        SPEC[id].name +
        '</b><small>' +
        (m ? '变异' : formName(id, { mut: false })) +
        ' · ' +
        (known ? '已点亮' : '待点亮') +
        '</small><small class="form-bonus">' +
        bondLabel(id, m) +
        '</small></button>'
      )
    }
  ).join('')}</div></aside>
 <section class="encounter card"><div class="encounter-thumb">${art('otter')}</div><div><small>${
    ENCOUNTERS.otter.region
  }</small><h2>${ENCOUNTERS.otter.title}</h2><p>${
    s.pets.otter ? ENCOUNTERS.otter.after : ENCOUNTERS.otter.before
  }</p></div><button class="btn" data-act="otterStory" ${s.clears < otterStage ? 'disabled' : ''}>${
    s.pets.otter ? '重温拾贝' : s.clears < otterStage ? '首通 3-3 开启' : '去渡口看看'
  }</button></section>
 <section class="encounter card"><div class="encounter-thumb">${art('shroom')}</div><div><small>${
    ENCOUNTERS.shroom.region
  }</small><h2>${ENCOUNTERS.shroom.title}</h2><p>${
    s.pets.shroom ? ENCOUNTERS.shroom.after : ENCOUNTERS.shroom.before
  }</p></div><button class="btn" data-act="encounter" ${
    s.clears < ENCOUNTERS.shroom.required ? 'disabled' : ''
  }>${
    s.pets.shroom ? '重温相遇' : s.clears < ENCOUNTERS.shroom.required ? '首通 2-1 开启' : '去渡口看看'
  }</button></section></div>`
}
export function inspectArt(id: string, variant = false, joined = false) {
  const key = id + (variant ? 'Mut' : ''),
    entry = FOLIO[key]
  if (!entry) return
  const known = id === 'hero' || !!s.forms[key],
    name = id === 'hero' ? '行云' : s.pets[id]?.name || SPEC[id].name
  const clue = variant
    ? '在灵宠养成中洗出并采用变异形态，即可收录本页。'
    : id === 'otter'
    ? ENCOUNTERS.otter.clue
    : id === 'shroom'
    ? ENCOUNTERS.shroom.clue
    : id === 'deer'
    ? '收集 6 颗神兽之灵后可以结契。'
    : '首通 1-3 后，它会加入队伍。'
  modal(
    joined ? '灵契初成' : entry.title,
    `<div class="folio folio-${id} ${variant ? 'rare' : ''}"><div class="folio-frame">${art(
      id,
      variant
    )}</div><small>${entry.place}</small><h3>${esc(name)}</h3><p class="folio-line" aria-live="polite">${
      known || id === 'deer' ? entry.line : clue
    }</p><div class="flex">
  ${known ? '<button class="soft" data-act="greet" data-id="' + key + '">' + entry.act + '</button>' : ''}${
      joined ? '<button class="btn" data-act="joinDeploy" data-id="' + id + '">携它出战</button>' : ''
    }</div></div>`
  )
}
export function otterMeeting(tied = false) {
  if (s.clears < otterStage || ui.busy || (ui.page === 'battle' && ui.battle?.round && !ui.finished)) return
  const owned = !!s.pets.otter
  modal(
    ENCOUNTERS.otter.title,
    `<div class="folio folio-otter"><div class="folio-frame scene-3">${art('otter')}</div><small>${
      ENCOUNTERS.otter.place
    }</small>
 <p class="folio-line">${tied ? ENCOUNTERS.otter.second : ENCOUNTERS.otter.first}</p>
 <button class="btn" data-act="${tied ? (owned ? 'close' : 'otterJoin') : 'otterMoor'}">${
      tied ? (owned ? ENCOUNTERS.otter.end : ENCOUNTERS.otter.join) : ENCOUNTERS.otter.next
    }</button></div>`
  )
}
export function mushroomMeeting(openBag = false) {
  if (s.clears < ENCOUNTERS.shroom.required) return
  const owned = !!s.pets.shroom
  modal(
    ENCOUNTERS.shroom.title,
    `<div class="folio folio-shroom"><div class="folio-frame">${art('shroom')}</div><small>${
      ENCOUNTERS.shroom.place
    }</small>
 <p class="folio-line">${openBag ? ENCOUNTERS.shroom.second : ENCOUNTERS.shroom.first}</p>
 <button class="btn" data-act="${openBag ? (owned ? 'close' : 'befriend') : 'liftBag'}">${
      openBag ? (owned ? ENCOUNTERS.shroom.end : ENCOUNTERS.shroom.join) : ENCOUNTERS.shroom.next
    }</button></div>`
  )
}
