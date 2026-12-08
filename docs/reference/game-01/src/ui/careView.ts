import {
  BOOK,
  BUILDS,
  CHARMS,
  WASH,
  REFORGE,
  SPEC,
  STAGES,
  PRIZES,
  num,
  physicalPet,
  acceptsBook,
  phaseLoot,
} from '../core/game'
import { game, s, ui } from './session'
import { $, icon, art, esc, portrait, skin, formName, sect } from './dom'
import type { BookId, PetState, WashResult } from '../core/game'

function statbox(id: string, p: WashResult | null, title: string, proposed = false, showArt = false) {
  return (
    '<div class="statbox ' +
    (proposed ? 'fresh' : '') +
    '"><h3>' +
    title +
    '</h3>' +
    (p && showArt
      ? '<figure class="roll-art ' + (p.mut ? 'rare' : '') + '">' + art(id, p.mut) + '</figure>'
      : '') +
    (p
      ? '<div>形态 <b>' +
        formName(id, p) +
        '</b></div><div>' +
        (physicalPet(id) ? '攻击' : '法术') +
        '资质 <b>' +
        p.apt +
        ' / 100</b></div><div>体力资质 <b>' +
        p.vit +
        ' / 100</b></div>'
      : '<span class="empty">消耗 1 颗还童丹，查看新结果</span>') +
    '</div>'
  )
}
export function drawCare() {
  const p = s.pets[ui.care],
    sp = SPEC[ui.care],
    st = game.hpStats(ui.care)
  $('#view').innerHTML = `<div class="care-grid"><aside class="roster card">${sect(
    'people',
    '我的灵宠'
  )}${Object.entries(s.pets)
    .map(
      ([id, v]) =>
        `<button class="pet-choice ${
          id === ui.care ? 'chosen' : ''
        }" data-act="pet" data-id="${id}">${portrait(id)}<span><b>${esc(v.name)}</b><small>${
          SPEC[id].role
        } · ${formName(id)}</small></span>${id === s.active ? '<i class="pill">出战</i>' : ''}</button>`
    )
    .join('')}</aside>
 <section class="workshop card"><div class="pet-dossier"><button class="pet-show ${skin(
   ui.care
 )} art-button" data-act="inspect" data-id="${ui.care}" data-mut="${p.mut ? 1 : 0}" aria-label="欣赏${esc(
    p.name
  )}立绘">${art(ui.care, p.mut)}<span class="inspect-mark">${icon(
    'album'
  )} 赏绘</span></button><div class="pet-details"><span class="pill ${
    p.mut || ui.care === 'deer' ? 'gold' : ''
  }">${formName(ui.care)} · ${sp.role}</span><h2>${esc(p.name)}</h2><p>${sp.desc}<br>招牌 · ${
    sp.trait
  }　成长 +${sp.growth}/级</p><p>Lv.${game.level()}　${sp.role === '物攻' ? '物攻' : '法攻'} ${
    st.atk
  }　气血 ${
    st.hp
  }</p><div class="flex"><button class="soft smallbtn" data-act="rename">改名</button><button class="btn smallbtn" data-act="deploy" data-id="${
    ui.care
  }" ${s.active === ui.care ? 'disabled' : ''}>${
    s.active === ui.care ? '已出战' : '设为出战'
  }</button></div></div></div>
 <div class="tabs"><button data-act="tab" data-id="wash" class="${
   ui.tab === 'wash' ? 'active' : ''
 }">宠物洗炼</button><button data-act="tab" data-id="books" class="${
    ui.tab === 'books' ? 'active' : ''
  }">兽诀打书</button><button data-act="tab" data-id="charms" class="${
    ui.tab === 'charms' ? 'active' : ''
  }">灵兽护符</button></div>
 ${ui.tab === 'wash' ? washPane(p) : ui.tab === 'charms' ? charmPane() : bookPane(p)}</section></div>`
}
function washPane(p: PetState) {
  if (ui.care === 'deer')
    return (
      '<p class="subnote">神兽结契时资质已定，可前往打书页自由装配兽诀。</p>' +
      statbox(ui.care, p, '神兽资质')
    )
  const remain = (p.starter ? WASH.firstFoxPity : WASH.normalPity) - p.dry
  return `<div class="flex"><b>${
    p.starter ? '初契保底' : '变异保底'
  }</b><span class="pill gold">最多再洗 ${remain} 次必出${
    p.starter ? '满攻变异' : '变异'
  }</span></div><div class="compare">${statbox(ui.care, p, '当前资质', false, !!p.preview)}${statbox(
    ui.care,
    p.preview,
    '洗炼结果',
    true,
    true
  )}</div>
 <p class="subnote">${
   p.preview
     ? '采用会更新外观与资质，保留会舍弃本次结果。名字与兽诀始终保留，本次洗炼的全队气血已入账。'
     : '每洗有 10% 概率变异，见到变异重计保底。每次消耗都为全队永久增加 1 点气血。'
 }</p><div class="dialog-actions">${
    p.preview
      ? '<button class="soft" data-act="keep">保留原结果</button><button class="btn" data-act="adopt">采用新结果</button>'
      : '<button class="btn hot" data-act="wash" ' +
        (s.dan ? '' : 'disabled') +
        '>' +
        icon('dan') +
        '洗炼一次 · 1 还童丹</button>'
  }</div>`
}
export function bookNames(keys: BookId[]) {
  return keys.map((k) => BOOK[k].name).join(' · ')
}
function bookOrigin(k: BookId) {
  const i = STAGES.findIndex((_, i) => PRIZES[i] === k || phaseLoot(i).includes(k))
  return i < 0 ? '' : '首通 ' + num(i) + ' 获得'
}
function presetsPane() {
  return (
    '<div class="phase-head"><h3>流派预设</h3><small>使用已拥有的书和护符</small></div><div class="loadouts">' +
    Object.entries(BUILDS)
      .map(([kind, build]) => {
        const plan = game.planBuild(ui.care, kind)
        if (!plan) return ''
        const { slots, charm, covered, donors, charmDonor } = plan
        const transfers = donors.map((x) => '从' + esc(s.pets[x.id].name) + '借《' + BOOK[x.k].name + '》')
        if (charmDonor && charm)
          transfers.push('从' + esc(s.pets[charmDonor].name) + '转入' + CHARMS[charm.id]!.name)
        const missing = build.skills.filter((k) => !covered.includes(k))
        const already =
          slots.every((k, i) => k === s.pets[ui.care].slots[i]) &&
          charm === (game.equippedCharm(ui.care) || null)
        return `<section class="build-card"><div class="phase-head"><strong>${build.name}</strong><small>${
          covered.length
        }/${build.skills.length} 技</small></div>
   <p>书格 · ${bookNames(slots.filter((k) => k !== null)) || '空位'}</p><p>护符 · ${
          charm ? CHARMS[charm.id]!.name + '（' + bookNames(charm.skills) + '）' : '空位'
        }</p>
   ${
     missing.length
       ? '<small>待成型 · ' + bookNames(missing) + '</small>'
       : '<small class="complete-build">流派已配齐</small>'
   }
   ${transfers.length ? '<small class="borrow-note">' + transfers.join('，') + '</small>' : ''}
   <button class="soft smallbtn" data-act="preset" data-id="${kind}" ${
          !covered.length || already ? 'disabled' : ''
        }>${!covered.length ? '尚缺兽诀' : already ? '已套用' : '一键套用'}</button></section>`
      })
      .join('') +
    '</div>'
  )
}
function charmPane() {
  const worn = game.equippedCharm(ui.care)
  const status = worn ? '当前佩戴 · ' + CHARMS[worn.id]!.name : '当前未佩戴护符'
  return `<div class="phase-head"><h3>灵兽护符</h3><span class="pill gold">${icon('stone')} 洗符石 ×${
    s.stones
  }</span></div>
 <p class="subnote">${status}。每宠 1 枚，额外技能与兽诀同名时只生效一次。</p>
 ${
   s.charms.length
     ? '<div class="charm-list">' +
       s.charms
         .map((c) => {
           const dual = c.skills.length === 2,
             owner =
               c.owner === ui.care
                 ? '本宠佩戴'
                 : c.owner
                 ? '由' + esc(s.pets[c.owner].name) + '佩戴'
                 : '护符匣'
           const badges = c.skills
             .map(
               (k) =>
                 '<span class="pill ' +
                 (acceptsBook(ui.care, k) ? '' : 'dormant') +
                 '">' +
                 BOOK[k].name +
                 (acceptsBook(ui.care, k) ? '' : ' · 本宠不适配') +
                 '</span>'
             )
             .join(' ')
           const action = c.owner === ui.care ? '免费摘下' : c.owner ? '转给本宠' : '佩戴'
           return `<article class="charm-row ${dual ? 'dual' : ''}"><div class="charm-icon">${icon(
             'amulet'
           )}</div><div class="charm-copy"><strong>${CHARMS[c.id]!.name}</strong><small>${owner} · ${
             dual ? '双技能' : '单技能'
           }</small><div>${badges}</div>
   <p class="subnote">${
     dual
       ? '双技能已成型'
       : '再铸最多 ' + (REFORGE.pity - c.rolls) + ' 次成双 · 成型后 ' + bookNames(CHARMS[c.id]!.pair)
   }</p>
   <div class="flex"><button class="soft smallbtn" data-act="charmWear" data-idx="${
     c.id
   }">${action}</button>
   ${
     dual
       ? ''
       : '<button class="btn smallbtn" data-act="reforge" data-idx="' +
         c.id +
         '" ' +
         (s.stones ? '' : 'disabled') +
         '>重铸 · 1 石</button>'
   }</div></div></article>`
         })
         .join('') +
       '</div>'
     : '<div class="empty-charm">' +
       icon('amulet') +
       '首通 1-3 苍岩古祠，可领第一枚护符和 5 颗洗符石。</div>'
 }
 <p class="subnote">每铸 25% 升双，原技能保留。每个首领首次通关给 1 符、5 石，3-3 固定双技能。重游首领给 1 石，初遇赤伞菇和抱贝獭各给 2 石。</p>`
}
function bookPane(p: PetState) {
  const cur = p.slots[ui.slot],
    incompatible = !acceptsBook(ui.care, ui.book)
  const owner = Object.entries(s.pets).find(([id, v]) => id !== ui.care && v.slots.includes(ui.book))
  const location =
    !s.bag[ui.book] && owner
      ? ' 《' + BOOK[ui.book].name + '》已装在' + esc(owner[1].name) + '身上，可在它的技能格中免费拆下。'
      : ''
  return `${presetsPane()}<b>技能格</b><div class="slots">${p.slots
    .map(
      (k, i) =>
        '<button data-act="slot" data-idx="' +
        i +
        '" class="slot ' +
        (ui.slot === i ? 'active' : '') +
        '"><small>技能格 ' +
        (i + 1) +
        '</small><strong>' +
        (k ? BOOK[k].name : '空技能格') +
        '</strong></button>'
    )
    .join('')}</div><b>兽诀背包</b><div class="bookshelf">${Object.entries(BOOK)
    .map(
      ([k, v]) =>
        '<button data-act="book" data-id="' +
        k +
        '" class="bookbtn ' +
        (ui.book === k ? 'active' : '') +
        '">' +
        icon('book') +
        '<b>' +
        v.name +
        '</b><small>持有 ' +
        s.bag[k as BookId] +
        '</small></button>'
    )
    .join('')}</div>
 <p class="subnote"><b>${BOOK[ui.book].name}</b> · ${BOOK[ui.book].desc} ${bookOrigin(ui.book)}。${
    incompatible ? ' 此宠的招牌攻击不适配该书。' : location
  }</p>
 <div class="dialog-actions"><button data-act="remove" class="soft" ${
   cur ? '' : 'disabled'
 }>免费拆书</button><button data-act="install" class="btn" ${
    !s.bag[ui.book] || p.slots.includes(ui.book) || incompatible ? 'disabled' : ''
  }>${cur ? '替换《' + BOOK[cur].name + '》并返还' : '装入技能格 ' + (ui.slot + 1)}</button></div>`
}
