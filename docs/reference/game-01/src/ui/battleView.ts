import { ENCOUNTERS, STAGES, BOSS_ART, otterStage, num, boss, alive, rewardList } from '../core/game'
import { game, s, ui } from './session'
import { findElement, $, icon, art, esc, portrait, skin, formName, sect, landscape } from './dom'
import type { Battle } from '../core/game'

function goalText() {
  if (ui.selected === otterStage && s.clears >= otterStage)
    return s.pets.otter
      ? ['河灯埠头', ENCOUNTERS.otter.battleTip]
      : [ENCOUNTERS.otter.title, ENCOUNTERS.otter.invite]
  if (!s.clears) return ['初识山灵', '首通青竹小径，领取 5 颗还童丹。']
  if (s.pets.fox.starter || s.pets.fox.preview)
    return ['洗炼小狐', '前 5 洗必见满攻变异狐，记得采用心仪的结果。']
  if (s.clears < 2) return ['寻找《连击》', '首通松风石桥，获得第一本连击兽诀。']
  if (!s.pets.fox.slots.includes('combo') && s.bag.combo)
    return ['研习《连击》', '在养成页选中小狐，把《连击》装入空技能格。']
  if (!s.pets.deer)
    return [
      '结契望舒灵鹿',
      s.spirits >= 6 ? '已集齐 6 灵，前往图鉴结契。' : '每关首通获得 1 灵，集齐 6 灵可兑换神兽。',
    ]
  return [
    '山海同行',
    s.clears >= STAGES.length
      ? '可回访旧地收集还童丹。'
      : s.clears >= otterStage
      ? '灯渡长街已开放，渡口有位新伙伴。'
      : '带着伙伴登上望舒天门。',
  ]
}
export function drawBattle() {
  const b = ui.battle || game.newBattle(ui.selected),
    i = b.i,
    g = goalText()
  $(
    '#view'
  ).innerHTML = `<div class="layout"><section class="battle-card card"><div class="route"><strong>关卡</strong><div class="nodes">${STAGES.map(
    (st, j) =>
      `<button class="node ${j > s.clears ? 'lock' : ''} ${j === ui.selected ? 'current' : ''} ${
        j && j % 3 === 0 ? 'chapter-start' : ''
      }" data-act="stage" data-idx="${j}" ${j > s.clears ? 'disabled' : ''} title="${num(j)} · ${st.name}${
        j > s.clears ? '（未解锁）' : ''
      }" aria-label="${num(j)} ${st.name}">${j > s.clears ? icon('lock') : ''}${num(j)}</button>`
  ).join('')}</div></div>
 <div class="field" id="field">${landscape(
   Math.floor(i / 3)
 )}<div class="sceneveil"></div><div class="fieldtop"><div class="place">${icon('mountain')}<div><small>${
    boss(i) ? '首领' : '关卡'
  } · ${num(i)}</small><b>${
    STAGES[i].name
  }</b></div></div><span class="round" id="round"></span></div><div id="units"></div></div>
 <div class="hudline">${icon(
   'scroll'
 )}<span id="battle-msg"></span><button data-act="logs">战报 ›</button></div>
 <div class="commands"><div class="cmd-label"><b>战斗指令</b><small>主角下令，灵宠随战</small></div><div class="cmdrow"><button class="cmd primary" data-act="attack">${icon(
   'sword'
 )}攻击</button><button class="cmd" data-act="skill">${icon(
    'skill'
  )}技能</button><button class="cmd" data-act="summon">${icon(
    'summon'
  )}召唤</button><button class="cmd" data-act="auto">${icon(
    'auto'
  )}自动</button><button class="speed" data-act="speed" aria-label="切换战斗倍速"></button></div></div></section>
 <aside class="side"><section class="sidecard card squad">${sect(
   'people',
   '出战阵容',
   '<small>队伍 Lv.' + game.level() + '</small>'
 )}<div class="teamlist" id="team"></div></section>
 <section class="sidecard card">${sect(
   'bag',
   i < s.clears ? '重游掉落' : '首通掉落'
 )}<div class="loot-list">${rewardList(i, i >= s.clears)
    .map(
      (r) =>
        '<div class="res-row"><span class="item-icon">' +
        icon(r.id) +
        '</span><span>' +
        r.name +
        '</span><b>×' +
        r.qty +
        '</b></div>'
    )
    .join('')}</div>${
    b.enemies.some((e) => e.id === 'wolf')
      ? '<p class="subnote wolf-note">狼受灵宠物攻后每回合最多反扑一次，偷袭或法术可避开。</p>'
      : ''
  }<div class="objective"><b>${icon('flag')}${g[0]}</b><p>${g[1]}</p>${
    i === otterStage && !s.pets.otter && (!ui.battle?.round || ui.finished)
      ? '<button class="btn smallbtn wharf-link" data-act="otterStory">去渡口看看</button>'
      : ''
  }</div></section></aside></div>`
  paintUnits(b)
  hud(b)
  keepStageVisible()
}
export function keepStageVisible() {
  const rail = findElement('.nodes'),
    current = rail?.querySelector('.current')
  if (!rail || !current || rail.scrollWidth <= rail.clientWidth) return
  const node = current.getBoundingClientRect(),
    bounds = rail.getBoundingClientRect()
  if (node.left < bounds.left || node.right > bounds.right)
    rail.scrollLeft += node.left - bounds.left - (rail.clientWidth - node.width) / 2
}
export function pos(key: string, b: Battle): number[] {
  if (key === 'hero') return [82, 78]
  if (key[0] !== 'e') return [63, 88]
  const a =
    b.enemies.length === 1
      ? [[30, 64]]
      : b.enemies.length === 2
      ? [
          [25, 65],
          [42, 53],
        ]
      : [
          [22, 65],
          [43, 50],
          [43, 73],
        ]
  return a[Number(key.slice(1))]
}
export function paintUnits(b: Battle) {
  const keys = [...b.enemies.map((e) => e.key), 'hero', b.active]
  $('#units').innerHTML = keys
    .map((key) => {
      const enemy = key[0] === 'e',
        u = game.getUnit(b, key),
        id = u.id,
        [x, y] = pos(key, b),
        big = enemy && boss(b.i) && key === 'e0'
      const sprite = big ? BOSS_ART[Math.floor(b.i / 3)] : id
      const flip = !enemy && id === 'shroom'
      return `<div id="u-${key}" ${
        enemy ? 'data-act="target" data-key="' + key + '"' : ''
      } class="unit actor-${id} ${enemy ? 'enemy' : skin(id)} ${
        enemy && b.focus === Number(key.slice(1)) ? 'focus' : ''
      }" style="left:${x}%;top:${y}%;z-index:${Math.floor(y / 8)};${
        big ? 'width:24%;height:47%' : ''
      }"><span class="nameplate">${skin(id) === 'divine' && !enemy ? '✦ ' : ''}${esc(
        game.battleName(b, key)
      )}${b.tideShell && key === 'e0' ? '<span id="tide-shell"></span>' : ''}</span><span class="minibars"><i><b data-meter="hp"></b></i>${
        u.cap ? '<i class="mana"><b data-meter="mp"></b></i>' : ''
      }</span><div class="bod"><div class="shadow"></div><div class="bob">${art(
        sprite,
        !enemy && !!s.pets[id]?.mut,
        flip
      )}</div></div></div>`
    })
    .join('')
  meters(b)
}
export function meters(b: Battle) {
  const shell = findElement('#tide-shell')
  if (shell) shell.textContent = b.tideShell === 'closed' ? '合甲' : '破甲'
  for (const key of [...b.enemies.map((e) => e.key), 'hero', b.active]) {
    const el = findElement('#u-' + key),
      u = game.getUnit(b, key)
    if (!el) continue
    el.classList.toggle('dead', !alive(u))
    el.querySelector<HTMLElement>('[data-meter="hp"]')!.style.width = (100 * u.hp) / u.max + '%'
    const mp = el.querySelector<HTMLElement>('[data-meter="mp"]')
    if (mp) mp.style.width = (100 * u.mp) / u.cap + '%'
  }
}
function healthRow(b: Battle, key: string) {
  const u = game.getUnit(b, key),
    name = game.battleName(b, key),
    tag = key === 'hero' ? '主角' : formName(key)
  return `<div class="team-row"><button class="portrait-button" data-act="inspect" data-id="${key}" data-mut="${
    s.pets[key]?.mut ? 1 : 0
  }" aria-label="欣赏${esc(name)}立绘" ${ui.busy ? 'disabled' : ''}>${portrait(
    key
  )}</button><div class="team-info"><header><b>${esc(name)}</b><span class="pill ${
    ['神兽', '变异'].includes(tag) ? 'gold' : ''
  }">${tag}</span></header><small>气血 ${u.hp}/${u.max} · 法力 ${u.mp}/${
    u.cap
  }</small><div class="bar"><b style="width:${
    (100 * u.hp) / u.max
  }%"></b></div><div class="bar mana"><b style="width:${(100 * u.mp) / u.cap}%"></b></div></div></div>`
}
export function hud(b: Battle) {
  if (ui.page !== 'battle') return
  $('#team').innerHTML = ['hero', b.active].map((k) => healthRow(b, k)).join('')
  $('#round').textContent = ui.finished ? '已结算' : b.round ? '第 ' + b.round + ' 回合' : '准备就绪'
  const wharfLink = findElement('.wharf-link')
  if (wharfLink) wharfLink.hidden = ui.busy || (b.round > 0 && !ui.finished)
  $('#battle-msg').textContent =
    ui.logs.at(-1) || (ui.finished ? '本场已结束，可再次挑战。' : b.tideShell
      ? '龟甲使灵宠物攻减半。用灵宠法术破甲，再用物攻可多打五成伤害。'
      : '点「攻击」出招，或开启自动战斗。')
  for (const a of ['attack', 'skill', 'summon'])
    $('[data-act="' + a + '"]').toggleAttribute('disabled', ui.busy)
  const au = $('[data-act="auto"]')
  const running = s.auto && b.round > 0 && !ui.finished
  au.classList.toggle('auto-on', running)
  au.setAttribute('aria-pressed', String(running))
  au.title = running ? '本回合结束后转为手动' : '开启自动战斗'
  $('[data-act="speed"]').textContent = s.speed + '×'
}
