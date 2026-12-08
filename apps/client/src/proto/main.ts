// 灵兽园：养成循环原型的页面。只做展示与操作，战斗结果全部来自 battle-core。
import type { Element } from '@wanlinglu/battle-core';
import { loadTables } from '@wanlinglu/data';
import { Assets } from 'pixi.js';
import { loadArt } from '../art.ts';
import type { ArtPack } from '../art.ts';
import { createBattlefield } from '../battlefield.ts';
import { RoundPlayback } from '../playback.ts';
import { createSoundPlayer, mountSoundControls } from '../sound.ts';
import { cachedDye, dyeImage, hasParts, swatchColor } from './dye-render.ts';
import type { PartColor } from './dye.ts';
import { foxDataUrl } from './vector-fox.ts';
import {
  acceptWash,
  aptScore,
  autoResolve,
  battleReport,
  enhance,
  enhanceCost,
  equip,
  expToNext,
  forge,
  itemNames,
  newGame,
  partDyeSpec,
  petStats,
  power,
  protoConfig as cfg,
  redeemBeast,
  settle,
  startBattle,
  toggleTeam,
  wash,
  zoneUnlocked,
} from './logic.ts';
import type {
  BattleReport,
  ItemKey,
  Look,
  Pet,
  Rewards,
  Save,
  StatKey,
  WashResult,
  Weapon,
} from './logic.ts';

const SAVE_KEY = 'wanlinglu-proto-v1';
const tables = loadTables();
const statNames: Record<StatKey, string> = {
  maxHp: '生命',
  maxMp: '灵力',
  atk: '物攻',
  matk: '法攻',
  def: '物防',
  mdef: '法防',
  spd: '速度',
  crit: '暴击',
};
const qualityName = (id: string) => tables.quality.find((q) => q.id === id)?.name ?? id;
const tierName = (id: string) => cfg.forge.tiers.find((t) => t.id === id)?.name ?? id;
const elementOf = (species: string) =>
  (tables.species.find((s) => s.id === species)?.element ?? 'none') as Element;
const elementColor: Record<Element, [string, string, string]> = {
  fire: ['#e58a5b', '#fbe2c8', '#c4573a'],
  water: ['#76b5c4', '#e3f1ee', '#3f8193'],
  wood: ['#8cbf72', '#eef4d9', '#5b8f4b'],
  metal: ['#d8c38a', '#faf2da', '#a98d4e'],
  earth: ['#b8946a', '#f2e3cc', '#7d5f3f'],
  none: ['#e6d3b3', '#fbf3e4', '#9a7d5a'],
};

type Child = Node | string | false | undefined | null;
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | boolean | ((e: Event) => void)> = {},
  ...children: Child[]
) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (value === false) continue;
    else if (value === true) el.setAttribute(key, '');
    else el.setAttribute(key, String(value));
  }
  for (const child of children) if (child) el.append(child);
  return el;
}

function loadSave(): Save {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (raw) {
      const save = JSON.parse(raw) as Save;
      if (save.v === 1) {
        for (const weapon of save.weapons) weapon.points ??= 0;
        return save;
      }
    }
  } catch {
    // 读不到存档就开新局。
  }
  return newGame(crypto.getRandomValues(new Uint32Array(1))[0], tables);
}

let save = loadSave();
let art: ArtPack = { units: new Map(), scenes: new Map() };
let tab: 'adventure' | 'pets' | 'forge' | 'beasts' = 'adventure';
let zoneId = cfg.zones[0].id;
let selectedPet = save.team[0];
let selectedWeapon: number | undefined;
let washCandidate: { petId: number; result: WashResult } | undefined;
let lastOutcome:
  { report?: BattleReport; rewards: Rewards; zone: string; count: number } | undefined;
let busy = false;
let selectedPart: string | undefined;

function persist() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // 隐私模式等情况下无法保存，本次游玩不受影响。
  }
}

const lookFilter = (look: Look) =>
  `hue-rotate(${look.hue}deg) saturate(${look.sat}%) brightness(${look.bright}%)`;

function critterSvg(element: Element) {
  const [body, belly, ear] = elementColor[element];
  return `<svg viewBox="-60 -120 120 124" aria-hidden="true">
    <ellipse cx="-22" cy="-6" rx="12" ry="8" fill="${ear}"/><ellipse cx="20" cy="-6" rx="12" ry="8" fill="${ear}"/>
    <polygon points="-34,-70 -40,-108 -12,-84" fill="${ear}"/><polygon points="10,-86 34,-110 32,-70" fill="${ear}"/>
    <ellipse cx="0" cy="-46" rx="46" ry="44" fill="${body}"/><ellipse cx="6" cy="-32" rx="28" ry="24" fill="${belly}"/>
    <ellipse cx="-4" cy="-56" rx="7" ry="9" fill="#2b2622"/><ellipse cx="24" cy="-56" rx="7" ry="9" fill="#2b2622"/>
    <circle cx="-1.5" cy="-59" r="2.6" fill="#fff"/><circle cx="26.5" cy="-59" r="2.6" fill="#fff"/>
    <ellipse cx="-12" cy="-40" rx="7" ry="4" fill="#f08c7c" opacity=".55"/><ellipse cx="34" cy="-40" rx="6" ry="4" fill="#f08c7c" opacity=".55"/>
    <path d="M8,-44 Q12,-39 16,-44" stroke="#2b2622" stroke-width="2" fill="none"/></svg>`;
}

// 分部位染色后的立绘异步生成，生成前先显示原图。
function applyParts(
  img: HTMLImageElement,
  species: string,
  url: string,
  parts: Record<string, PartColor>,
) {
  const hit = cachedDye(species, parts);
  if (hit) {
    img.src = hit;
    return;
  }
  img.src = url;
  void dyeImage(species, url, parts).then((dyed) => {
    if (img.dataset.want === JSON.stringify(parts)) img.src = dyed;
  });
  img.dataset.want = JSON.stringify(parts);
}

const useVector = (species: string) => species === 'jiuweihu' && !!save.vectorFox;

function portrait(
  species: string,
  look: Look,
  extra = '',
  parts?: Record<string, PartColor>,
  vector = useVector(species),
) {
  const wrap = h('div', { class: 'portrait ' + extra });
  const unitArt = art.units.get(species);
  const body = h('div', { class: 'body' });
  const dyed = (vector || unitArt) && hasParts(parts) && partDyeSpec(species);
  if (vector) {
    body.append(h('img', { src: foxDataUrl(parts ?? {}), alt: '', draggable: 'false' }));
  } else if (unitArt) {
    const img = h('img', { src: unitArt.url, alt: '', draggable: 'false' });
    if (unitArt.facing === 'left') img.style.transform = 'scaleX(-1)';
    if (dyed) applyParts(img, species, unitArt.url, parts!);
    body.append(img);
  } else body.innerHTML = critterSvg(elementOf(species));
  if (!dyed) body.style.filter = lookFilter(look);
  wrap.append(body);
  return wrap;
}

function petPortrait(pet: Pet, extra = '') {
  const classes = [extra, pet.beast && 'is-beast', pet.mutant && 'is-mutant', 'q-' + pet.quality];
  return portrait(pet.species, pet.look, classes.filter(Boolean).join(' '), pet.parts);
}

function chip(text: string, cls = '') {
  return h('span', { class: 'chip ' + cls }, text);
}

function renderPurse() {
  const purse = document.getElementById('purse')!;
  purse.replaceChildren(
    ...(Object.keys(itemNames) as ItemKey[]).map((key) =>
      h('span', { class: 'item item-' + key }, h('b', {}, String(save.items[key])), itemNames[key]),
    ),
    h('span', { class: 'item' }, h('b', {}, String(save.wins)), '胜场'),
    h(
      'span',
      { class: 'item gift' },
      h('b', {}, `${save.giftProgress}/${cfg.gift.everyWins}`),
      '下一份灵礼',
    ),
  );
}

const sound = createSoundPlayer();
mountSoundControls(sound, document.getElementById('sound-toggle') as HTMLButtonElement);

// ——— 揭晓动画：神兽、礼品宠、变异、极品灵器 ———
let revealQueue = Promise.resolve();
function reveal(title: string, subtitle: string, figure: Node, tone: 'gold' | 'jade' | 'violet') {
  revealQueue = revealQueue.then(
    () =>
      new Promise<void>((resolve) => {
        const host = document.getElementById('reveal')!;
        host.className = 'reveal tone-' + tone;
        const close = h('button', { type: 'button', class: 'primary' }, '收下');
        host.replaceChildren(
          h('div', { class: 'rays', 'aria-hidden': 'true' }),
          h(
            'div',
            { class: 'reveal-card', role: 'dialog', 'aria-label': title },
            h('p', { class: 'reveal-kicker' }, subtitle),
            figure,
            h('h2', {}, title),
            close,
          ),
        );
        host.hidden = false;
        sound.play('sfx_success');
        const done = () => {
          host.hidden = true;
          host.replaceChildren();
          resolve();
        };
        close.onclick = done;
        host.onclick = (e) => {
          if (e.target === host) done();
        };
        close.focus({ preventScroll: true });
      }),
  );
}

function revealPet(pet: Pet, kicker: string) {
  const tone = pet.beast
    ? 'gold'
    : pet.quality === 'shen' || pet.quality === 'xian'
      ? 'violet'
      : 'jade';
  reveal(
    `${pet.name} · ${qualityName(pet.quality)}品`,
    kicker,
    h('div', { class: 'reveal-figure' }, petPortrait(pet, 'xl')),
    tone,
  );
}

// ——— 历练 ———
function applyOutcome(zone: string, results: { report: BattleReport; rewards: Rewards }[]) {
  const total: Rewards = {
    win: results.every((r) => r.rewards.win),
    exp: 0,
    items: {},
    levelUps: [],
  };
  const levels = new Map<number, { name: string; from: number; to: number }>();
  for (const { rewards } of results) {
    total.exp += rewards.exp;
    for (const [k, v] of Object.entries(rewards.items) as [ItemKey, number][])
      total.items[k] = (total.items[k] ?? 0) + v;
    for (const up of rewards.levelUps) {
      const seen = levels.get(up.petId);
      levels.set(up.petId, { name: up.name, from: seen?.from ?? up.from, to: up.to });
    }
    if (rewards.gift) revealPet(rewards.gift, '灵礼送达 · 新的伙伴');
  }
  total.levelUps = [...levels].map(([petId, v]) => ({ petId, ...v }));
  lastOutcome = { report: results.at(-1)?.report, rewards: total, zone, count: results.length };
  persist();
  render();
}

// 战报按站位记录单位（player_0 等），开战时记下站位到灵兽的对应关系。
let unitToPet: Record<string, number> = {};
function fight(zone: string) {
  const { state, petIds, slots } = startBattle(save, zone, tables);
  unitToPet = Object.fromEntries(slots.map((slot, i) => ['player_' + slot, petIds[i]]));
  const { final, rounds } = autoResolve(state);
  return { report: battleReport(rounds, final), rounds, initial: state, petIds };
}

function quick(times: number) {
  if (busy) return;
  const results: { report: BattleReport; rewards: Rewards }[] = [];
  for (let i = 0; i < times; i++) {
    const battle = fight(zoneId);
    const rewards = settle(save, zoneId, battle.petIds, battle.report.result === 'player', tables);
    results.push({ report: battle.report, rewards });
    if (!rewards.win) break;
  }
  applyOutcome(zoneId, results);
}

let field: Awaited<ReturnType<typeof createBattlefield>> | undefined;
async function watchBattle() {
  if (busy) return;
  busy = true;
  const host = document.getElementById('watch')!;
  const phase = document.getElementById('watch-phase')!;
  const skip = document.getElementById('watch-skip') as HTMLButtonElement;
  const close = document.getElementById('watch-close') as HTMLButtonElement;
  host.hidden = false;
  close.hidden = true;
  skip.hidden = false;
  try {
    // 用出战灵兽的染色立绘重建战场（同一物种多只时以靠前的一只为准）。
    const units = new Map(art.units);
    if (save.vectorFox) units.set('jiuweihu', { url: foxDataUrl(), facing: 'right' });
    for (const pet of [...teamPetsOf()].reverse()) {
      if (useVector(pet.species)) {
        units.set(pet.species, { url: foxDataUrl(pet.parts ?? {}), facing: 'right' });
        continue;
      }
      const base = art.units.get(pet.species);
      if (base && hasParts(pet.parts) && partDyeSpec(pet.species)) {
        units.set(pet.species, { ...base, url: await dyeImage(pet.species, base.url, pet.parts) });
      }
    }
    field?.destroy();
    field = await createBattlefield(document.getElementById('watch-board')!, tables, {
      ...art,
      units,
    });
    const zone = cfg.zones.find((z) => z.id === zoneId)!;
    field.setStage(zone.scene);
    field.onCue((cue) => sound.play(cue.sound, cue.pitch));
    const battle = fight(zoneId);
    let skipped = false;
    const playback = new RoundPlayback({
      onEvent: (event, frame) => field!.render(frame, event, 2),
      onFinish: (final) => field!.render(final),
    });
    skip.onclick = () => {
      skipped = true;
      playback.skip();
    };
    let state = battle.initial;
    field.render(state);
    for (const round of battle.rounds) {
      phase.textContent = `${zone.name} · 第 ${round.state.round} 回合`;
      if (skipped) field.render(round.state);
      else await playback.play(state, round);
      state = round.state;
    }
    const win = battle.report.result === 'player';
    phase.textContent = win
      ? battle.report.rounds <= 1
        ? '一回合清场！'
        : `${battle.report.rounds} 回合获胜`
      : '历练失利';
    const rewards = settle(save, zoneId, battle.petIds, win, tables);
    skip.hidden = true;
    close.hidden = false;
    close.focus({ preventScroll: true });
    await new Promise<void>((resolve) => (close.onclick = () => resolve()));
    host.hidden = true;
    applyOutcome(zoneId, [{ report: battle.report, rewards }]);
  } catch (error) {
    phase.textContent = '观战出错：' + (error instanceof Error ? error.message : String(error));
    console.error(error);
    close.hidden = false;
    close.onclick = () => (host.hidden = true);
  } finally {
    busy = false;
  }
}

function reportPanel() {
  if (!lastOutcome) {
    return h(
      'section',
      { class: 'panel report empty' },
      h('h2', {}, '战报'),
      h('p', {}, '选一处历练地出发。胜利得经验、灵石，还可能掉落神兽之灵、洗髓露和器胚。'),
    );
  }
  const { report, rewards, zone, count } = lastOutcome;
  const zoneName = cfg.zones.find((z) => z.id === zone)?.name ?? zone;
  const stamps: Node[] = [];
  if (report?.result === 'player') {
    if (report.rounds <= 1) stamps.push(h('span', { class: 'stamp big' }, '一回合清场'));
    else if (report.flawless) stamps.push(h('span', { class: 'stamp' }, '毫发无伤'));
  }
  const title = rewards.win
    ? count > 1
      ? `${zoneName} · 连胜 ${count} 场`
      : `${zoneName} · 胜利`
    : count > 1
      ? `${zoneName} · 第 ${count} 场失利`
      : `${zoneName} · 失利`;
  const damageRows: Node[] = [];
  if (report) {
    const max = Math.max(1, ...Object.values(report.damage));
    for (const [unitId, dmg] of Object.entries(report.damage).sort((a, b) => b[1] - a[1])) {
      const pet = save.pets.find((p) => p.id === unitToPet[unitId]);
      damageRows.push(
        h(
          'li',
          {},
          h('span', { class: 'who' }, pet?.name ?? unitId),
          h('span', { class: 'bar' }, h('i', { style: `width:${(dmg / max) * 100}%` })),
          h(
            'span',
            { class: 'num' },
            `${dmg}${report.kills[unitId] ? ` · 击倒 ${report.kills[unitId]}` : ''}`,
          ),
        ),
      );
    }
  }
  return h(
    'section',
    { class: 'panel report' + (rewards.win ? ' win' : ' lose') },
    h('h2', {}, title, ...stamps),
    report && h('p', { class: 'sub' }, `最后一场 ${report.rounds} 回合 · 我方承伤 ${report.taken}`),
    damageRows.length > 0 && h('ol', { class: 'damage' }, ...damageRows),
    rewards.win &&
      h(
        'div',
        { class: 'loot' },
        chip(`经验 +${rewards.exp}`),
        ...(Object.entries(rewards.items) as [ItemKey, number][]).map(([k, v]) =>
          chip(`${itemNames[k]} +${v}`, 'loot-' + k),
        ),
      ),
    rewards.levelUps.length > 0 &&
      h(
        'p',
        { class: 'levelups' },
        rewards.levelUps.map((u) => `${u.name} ${u.from}→${u.to} 级`).join('　'),
      ),
    !rewards.win && h('p', { class: 'sub' }, '再练几级、洗一洗资质或者换把灵器再来。'),
  );
}

function adventureView() {
  const zones = cfg.zones.map((zone, index) => {
    const open = zoneUnlocked(save, index);
    return h(
      'button',
      {
        type: 'button',
        class: 'zone' + (zone.id === zoneId ? ' on' : ''),
        disabled: !open,
        'aria-pressed': String(zone.id === zoneId),
        onclick: () => {
          zoneId = zone.id;
          render();
        },
      },
      h('b', {}, zone.name),
      h('span', {}, open ? `推荐 ${zone.recommend} 级` : `灵兽达到 ${zone.recommend - 2} 级开放`),
      h(
        'small',
        {},
        zone.drops
          .filter((d) => d.item === 'essence')
          .map((d) => `神兽之灵 ${d.chancePermille / 10}%`)
          .join(''),
      ),
    );
  });
  const team = save.team
    .map((id) => save.pets.find((p) => p.id === id))
    .filter((p): p is Pet => !!p);
  return h(
    'div',
    { class: 'adventure' },
    h(
      'section',
      { class: 'panel zones' },
      h('h2', {}, '历练地'),
      h('div', { class: 'zone-list' }, ...zones),
    ),
    h(
      'section',
      { class: 'panel party' },
      h('h2', {}, '出战灵兽'),
      h(
        'div',
        { class: 'party-row' },
        ...team.map((pet) =>
          h(
            'div',
            { class: 'party-pet' },
            petPortrait(pet, 'sm'),
            h('b', {}, pet.name),
            h('span', {}, `${pet.level} 级 · ${pet.row === 'front' ? '前排' : '后排'}`),
          ),
        ),
      ),
      h(
        'div',
        { class: 'actions' },
        h(
          'button',
          { type: 'button', class: 'primary', onclick: () => void watchBattle() },
          '出征观战',
        ),
        h('button', { type: 'button', onclick: () => quick(1) }, '速战一场'),
        h('button', { type: 'button', onclick: () => quick(10) }, '连战十场'),
      ),
    ),
    reportPanel(),
  );
}

// ——— 灵兽 ———
function statTable(pet: Pet) {
  const stats = petStats(save, pet, tables);
  return h(
    'dl',
    { class: 'stats' },
    ...(Object.keys(statNames) as StatKey[]).flatMap((k) => [
      h('dt', {}, statNames[k]),
      h('dd', {}, String(stats[k])),
    ]),
  );
}

function aptBars(apt: Pet['apt'], compare?: Pet['apt']) {
  const [lo, hi] = [800, 1300];
  return h(
    'ul',
    { class: 'apt' },
    ...(cfg.aptitude.stats as StatKey[]).map((k) => {
      const v = apt[k] ?? 1000;
      const diff = compare ? v - (compare[k] ?? 1000) : 0;
      return h(
        'li',
        {},
        h('span', {}, statNames[k]),
        h('span', { class: 'bar' }, h('i', { style: `width:${((v - lo) / (hi - lo)) * 100}%` })),
        h(
          'span',
          { class: 'num' + (diff > 0 ? ' up' : diff < 0 ? ' down' : '') },
          String(v) + (compare && diff ? ` ${diff > 0 ? '+' : ''}${diff}` : ''),
        ),
      );
    }),
  );
}

function teamPetsOf() {
  return save.team.map((id) => save.pets.find((p) => p.id === id)).filter((p): p is Pet => !!p);
}

// 染色只用色板：点哪个颜色，宠物就染成哪个颜色。
function partDyePanel(pet: Pet) {
  const spec = partDyeSpec(pet.species)!;
  const parts = pet.parts ?? {};
  const part = spec.parts.find((p) => p.id === selectedPart) ?? spec.parts[0];
  selectedPart = part.id;
  const current = parts[part.id];
  const choose = (color: PartColor | undefined) => {
    const next = { ...parts };
    if (color) next[part.id] = color;
    else delete next[part.id];
    pet.parts = hasParts(next) ? next : undefined;
    persist();
    render();
  };
  const same = (a: PartColor | undefined, b: PartColor) =>
    !!a && a.hue === b.hue && a.sat === b.sat && a.light === b.light;
  return h(
    'div',
    { class: 'dye part-dye' },
    pet.species === 'jiuweihu' &&
      h(
        'div',
        { class: 'style-compare' },
        h('h3', {}, '画风对比', h('small', {}, '点选后全游戏的九尾狐都换成这种画风')),
        h(
          'div',
          { class: 'palette styles', role: 'radiogroup', 'aria-label': '画风' },
          ...(
            [
              ['手绘', false],
              ['矢量', true],
            ] as const
          ).map(([name, vector]) =>
            h(
              'button',
              {
                type: 'button',
                role: 'radio',
                'aria-checked': String(!!save.vectorFox === vector),
                onclick: () => {
                  save.vectorFox = vector;
                  persist();
                  render();
                },
              },
              portrait(pet.species, pet.look, 'lg', pet.parts, vector),
              name,
            ),
          ),
        ),
      ),
    // 窄屏时大头像在上方滚走了，这里放一个吸顶预览，边选边看。
    h('div', { class: 'dye-preview', 'aria-hidden': 'true' }, petPortrait(pet, 'lg')),
    h(
      'h3',
      {},
      '染色',
      spec.mutant && pet.mutant && h('small', {}, `变异专属：异色·${spec.mutant.name}`),
    ),
    h(
      'div',
      { class: 'part-tabs', role: 'tablist', 'aria-label': '部位' },
      ...spec.parts.map((p) =>
        h(
          'button',
          {
            type: 'button',
            role: 'tab',
            'aria-selected': String(p.id === part.id),
            onclick: () => {
              selectedPart = p.id;
              render();
            },
          },
          h('i', {
            class: parts[p.id] ? '' : 'orig',
            style: parts[p.id] ? `background:${swatchColor(parts[p.id]!, p.sample)}` : '',
          }),
          p.name,
        ),
      ),
    ),
    h(
      'div',
      { class: 'palette', role: 'radiogroup', 'aria-label': part.name + '的颜色' },
      h(
        'button',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': String(!current),
          onclick: () => choose(undefined),
        },
        h('i', { class: 'orig' }),
        '本色',
      ),
      ...cfg.partDye.palette.map((c) =>
        h(
          'button',
          {
            type: 'button',
            role: 'radio',
            'aria-checked': String(same(current, c)),
            onclick: () => choose({ hue: c.hue, sat: c.sat, light: c.light }),
          },
          h('i', { style: `background:${swatchColor(c, part.sample)}` }),
          c.name,
        ),
      ),
    ),
    h(
      'div',
      { class: 'actions' },
      spec.mutant &&
        h(
          'button',
          {
            type: 'button',
            disabled: !pet.mutant,
            onclick: () => {
              pet.parts = structuredClone(spec.mutant!.colors);
              persist();
              render();
            },
          },
          pet.mutant ? `换上异色·${spec.mutant.name}` : `异色·${spec.mutant.name}（变异解锁）`,
        ),
      h(
        'button',
        {
          type: 'button',
          disabled: !hasParts(pet.parts),
          onclick: () => {
            pet.parts = undefined;
            persist();
            render();
          },
        },
        '全部恢复本色',
      ),
    ),
  );
}

function dyePanel(pet: Pet) {
  if (partDyeSpec(pet.species) && art.units.has(pet.species)) return partDyePanel(pet);
  // 整体染色：色板上直接显示这只灵兽染完的样子。
  const same = (p: { hue: number; sat: number; bright: number }) =>
    pet.look.hue === p.hue && pet.look.sat === p.sat && pet.look.bright === p.bright;
  return h(
    'div',
    { class: 'dye' },
    h('div', { class: 'dye-preview', 'aria-hidden': 'true' }, petPortrait(pet, 'lg')),
    h('h3', {}, '染色'),
    h(
      'div',
      { class: 'palette thumbs', role: 'radiogroup', 'aria-label': '颜色' },
      ...cfg.dyePresets.map((p) =>
        h(
          'button',
          {
            type: 'button',
            role: 'radio',
            'aria-checked': String(same(p)),
            onclick: () => {
              pet.look = { hue: p.hue, sat: p.sat, bright: p.bright };
              persist();
              render();
            },
          },
          portrait(pet.species, { hue: p.hue, sat: p.sat, bright: p.bright }, 'sm'),
          p.name,
        ),
      ),
    ),
  );
}

function petDetail(pet: Pet) {
  const need = expToNext(pet, tables);
  const inTeam = save.team.includes(pet.id);
  const candidate = washCandidate?.petId === pet.id ? washCandidate.result : undefined;
  const weaponOptions = [
    h('option', { value: '' }, '不装备'),
    ...save.weapons.map((w) => {
      const holder = save.pets.find((p) => p.weapon === w.id);
      return h(
        'option',
        { value: w.id, selected: pet.weapon === w.id },
        `${tierName(w.tier)}·${w.name}${w.plus ? ' +' + w.plus : ''}${holder && holder.id !== pet.id ? `（${holder.name}）` : ''}`,
      );
    }),
  ];
  return h(
    'section',
    { class: 'panel pet-detail' },
    h(
      'div',
      { class: 'pet-hero' },
      petPortrait(pet, 'lg'),
      h(
        'div',
        { class: 'pet-title' },
        h('h2', {}, pet.name),
        h(
          'div',
          { class: 'chips' },
          chip(qualityName(pet.quality) + '品', 'q-' + pet.quality),
          pet.beast && chip('神兽', 'gold'),
          pet.mutant && chip('变异', 'violet'),
          chip(`资质 ${aptScore(pet)}`),
          chip(`战力 ${power(petStats(save, pet, tables))}`),
        ),
        h(
          'p',
          { class: 'sub' },
          need ? `${pet.level} 级 · 经验 ${pet.exp}/${need}` : `${pet.level} 级 · 已满级`,
        ),
        h(
          'div',
          { class: 'actions' },
          h(
            'button',
            {
              type: 'button',
              class: inTeam ? '' : 'primary',
              onclick: () => {
                toggleTeam(save, pet.id);
                persist();
                render();
              },
            },
            inTeam ? '休息' : save.team.length >= cfg.teamSize ? '出战（队伍已满）' : '出战',
          ),
          h(
            'button',
            {
              type: 'button',
              onclick: () => {
                pet.row = pet.row === 'front' ? 'back' : 'front';
                persist();
                render();
              },
            },
            pet.row === 'front' ? '站位：前排' : '站位：后排',
          ),
        ),
      ),
    ),
    h(
      'div',
      { class: 'pet-cols' },
      h(
        'div',
        {},
        h('h3', {}, '属性'),
        statTable(pet),
        h('h3', {}, '灵器'),
        h(
          'select',
          {
            onchange: (e: Event) => {
              const v = (e.target as HTMLSelectElement).value;
              equip(save, pet.id, v ? Number(v) : undefined);
              persist();
              render();
            },
          },
          ...weaponOptions,
        ),
      ),
      h(
        'div',
        {},
        h(
          'h3',
          {},
          '资质',
          h('small', {}, `变异保底 ${pet.washFails}/${tables.pity.wash.pityCount}`),
        ),
        aptBars(pet.apt),
        candidate &&
          h(
            'div',
            { class: 'candidate' + (candidate.mutant ? ' mutant' : '') },
            h(
              'h3',
              {},
              candidate.mutant ? (candidate.byPity ? '保底变异！' : '变异！') : '新资质',
              h('small', {}, `总评 ${aptScore({ apt: candidate.apt })}`),
            ),
            aptBars(candidate.apt, pet.apt),
            h(
              'div',
              { class: 'actions' },
              h(
                'button',
                {
                  type: 'button',
                  class: 'primary',
                  onclick: () => {
                    acceptWash(save, pet.id, candidate);
                    washCandidate = undefined;
                    persist();
                    render();
                  },
                },
                '替换',
              ),
              h(
                'button',
                {
                  type: 'button',
                  onclick: () => {
                    washCandidate = undefined;
                    render();
                  },
                },
                '保留原资质',
              ),
            ),
          ),
        h(
          'button',
          {
            type: 'button',
            disabled: save.items.marrow < cfg.aptitude.washCost.marrow,
            onclick: () => {
              const result = wash(save, pet.id, tables);
              sound.play('sfx_reroll');
              washCandidate = { petId: pet.id, result };
              persist();
              if (result.mutant) {
                const mutantLook = pet.mutant ? undefined : partDyeSpec(pet.species)?.mutant;
                const preview = {
                  ...pet,
                  apt: result.apt,
                  mutant: true,
                  parts: mutantLook ? mutantLook.colors : pet.parts,
                };
                reveal(
                  `${pet.name} · 变异`,
                  mutantLook ? `异色·${mutantLook.name}` : '洗练出异色资质',
                  h('div', { class: 'reveal-figure' }, petPortrait(preview, 'xl')),
                  'violet',
                );
              }
              render();
            },
          },
          `洗练（洗髓露 ${save.items.marrow}）`,
        ),
        dyePanel(pet),
      ),
    ),
  );
}

function petsView() {
  const pet = save.pets.find((p) => p.id === selectedPet) ?? save.pets[0];
  selectedPet = pet.id;
  const sorted = [...save.pets].sort(
    (a, b) =>
      Number(save.team.includes(b.id)) - Number(save.team.includes(a.id)) ||
      Number(!!b.beast) - Number(!!a.beast) ||
      b.level - a.level ||
      a.id - b.id,
  );
  return h(
    'div',
    { class: 'pets' },
    h(
      'section',
      { class: 'panel roster' },
      h(
        'h2',
        {},
        `灵兽 ${save.pets.length}`,
        h('small', {}, `出战 ${save.team.length}/${cfg.teamSize}`),
      ),
      h(
        'div',
        { class: 'roster-grid' },
        ...sorted.map((p) =>
          h(
            'button',
            {
              type: 'button',
              class:
                'pet-card' +
                (p.id === pet.id ? ' on' : '') +
                (save.team.includes(p.id) ? ' in-team' : ''),
              onclick: () => {
                selectedPet = p.id;
                render();
              },
            },
            petPortrait(p, 'sm'),
            h('b', {}, p.name),
            h('span', {}, `${p.level} 级 · ${qualityName(p.quality)}`),
          ),
        ),
      ),
    ),
    petDetail(pet),
  );
}

// ——— 灵器坊 ———
function weaponCard(w: Weapon, onClick?: () => void) {
  const holder = save.pets.find((p) => p.weapon === w.id);
  return h(
    'button',
    {
      type: 'button',
      class:
        `weapon t-${w.tier}` +
        (w.perfect ? ' perfect' : '') +
        (w.id === selectedWeapon ? ' on' : ''),
      onclick: onClick ?? (() => undefined),
    },
    h('b', {}, `${w.name}${w.plus ? ' +' + w.plus : ''}`),
    h('span', { class: 'tier' }, tierName(w.tier) + (w.perfect ? ' · 极品' : '')),
    h(
      'ul',
      {},
      ...w.affixes.map((a) =>
        h('li', {}, `${statNames[a.stat]} +${a.value}`, h('small', {}, ` / ${a.max}`)),
      ),
    ),
    holder && h('small', { class: 'holder' }, '装备于 ' + holder.name),
  );
}

function shareCard(w: Weapon): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const scale = 2;
  canvas.width = 420 * scale;
  canvas.height = 560 * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  const tierColor: Record<string, string> = {
    fan: '#637368',
    ling: '#276558',
    xian: '#6b4fa0',
    shen: '#c99445',
  };
  ctx.fillStyle = '#f5f1e6';
  ctx.fillRect(0, 0, 420, 560);
  ctx.strokeStyle = tierColor[w.tier];
  ctx.lineWidth = 3;
  ctx.strokeRect(14, 14, 392, 532);
  ctx.strokeStyle = '#dcd8c6';
  ctx.lineWidth = 1;
  ctx.strokeRect(22, 22, 376, 516);
  ctx.fillStyle = '#193f39';
  ctx.font = '700 15px "Songti SC", "Noto Serif CJK SC", serif';
  ctx.textAlign = 'center';
  ctx.fillText('万 灵 录 · 灵 器 坊', 210, 58);
  ctx.fillStyle = tierColor[w.tier];
  ctx.font = '700 44px "Songti SC", "Noto Serif CJK SC", serif';
  ctx.fillText(w.name + (w.plus ? ` +${w.plus}` : ''), 210, 140);
  ctx.font = '600 18px sans-serif';
  ctx.fillText(tierName(w.tier) + (w.perfect ? ' · 极品' : ''), 210, 176);
  ctx.textAlign = 'left';
  w.affixes.forEach((a, i) => {
    const y = 236 + i * 58;
    ctx.fillStyle = '#243f37';
    ctx.font = '600 18px sans-serif';
    ctx.fillText(`${statNames[a.stat]}  +${a.value}`, 60, y);
    ctx.fillStyle = '#dcd8c6';
    ctx.fillRect(60, y + 12, 300, 8);
    ctx.fillStyle = a.value * 1000 >= a.max * cfg.forge.perfectRollPermille ? '#c99445' : '#5f9e86';
    ctx.fillRect(60, y + 12, (300 * a.value) / a.max, 8);
  });
  if (w.perfect) {
    ctx.save();
    ctx.translate(330, 470);
    ctx.rotate(-0.2);
    ctx.fillStyle = '#b95732';
    ctx.fillRect(-46, -46, 92, 92);
    ctx.fillStyle = '#fff3dc';
    ctx.font = '700 36px "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.fillText('极品', 0, 13);
    ctx.restore();
  }
  ctx.fillStyle = '#637368';
  ctx.font = '13px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(new Date().toLocaleDateString('zh-CN') + ' 打造', 40, 520);
  return canvas;
}

let shared: { id: number; url: string } | undefined;

function forgeView() {
  const { cost } = cfg.forge;
  const can = save.items.blank >= cost.blank && save.items.lingshi >= cost.lingshi;
  const weapon = save.weapons.find((w) => w.id === selectedWeapon);
  const list = [...save.weapons].sort((a, b) => b.id - a.id);
  return h(
    'div',
    { class: 'forge' },
    h(
      'section',
      { class: 'panel forge-top' },
      h('h2', {}, '打造灵器'),
      h(
        'p',
        { class: 'sub' },
        `每次消耗 器胚 ${cost.blank}、灵石 ${cost.lingshi}。品阶越高词条越多；仙品以上且词条全部接近上限即为极品。`,
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'primary',
          disabled: !can,
          onclick: () => {
            const w = forge(save);
            sound.play('sfx_reroll');
            selectedWeapon = w.id;
            persist();
            if (w.perfect || w.tier === 'shen') {
              reveal(
                `${w.name} · ${tierName(w.tier)}`,
                w.perfect ? '极品出世！' : '神品灵器',
                h('div', { class: 'reveal-figure' }, weaponCard(w)),
                'gold',
              );
            }
            render();
          },
        },
        `打造（器胚 ${save.items.blank}）`,
      ),
    ),
    weapon &&
      h(
        'section',
        { class: 'panel forge-detail' },
        weaponCard(weapon),
        h(
          'div',
          { class: 'enhance' },
          h('h3', {}, '强化'),
          weapon.plus >= cfg.enhance.maxLevel
            ? h('p', {}, '已强化到顶。')
            : h(
                'p',
                { class: 'sub' },
                `+${weapon.plus} → +${weapon.plus + 1}：成功率 ${cfg.enhance.chancePermille[weapon.plus] / 10}%，失败不掉级。保底 ${weapon.points}/${tables.pity.enhance.pityPoints}`,
              ),
          weapon.plus < cfg.enhance.maxLevel &&
            h(
              'button',
              {
                type: 'button',
                disabled: save.items.lingshi < enhanceCost(weapon),
                onclick: () => {
                  const result = enhance(save, weapon.id, tables);
                  if (result.success) sound.play('sfx_success');
                  persist();
                  render();
                  const msg = document.getElementById('enhance-msg');
                  if (msg)
                    msg.textContent = result.success
                      ? result.byPity
                        ? `保底成功！+${result.plus}`
                        : `成功！+${result.plus}`
                      : '失败，保底点 +1';
                },
              },
              `强化（灵石 ${enhanceCost(weapon)}）`,
            ),
          h('p', { id: 'enhance-msg', class: 'msg', role: 'status' }),
          h('h3', {}, '分享'),
          h(
            'button',
            {
              type: 'button',
              onclick: () => {
                if (shared) URL.revokeObjectURL(shared.url);
                shareCard(weapon).toBlob((blob) => {
                  if (!blob) return;
                  shared = { id: weapon.id, url: URL.createObjectURL(blob) };
                  render();
                });
              },
            },
            '生成分享图',
          ),
          shared?.id === weapon.id &&
            h(
              'div',
              { class: 'share' },
              h('img', { src: shared.url, alt: weapon.name + ' 分享图' }),
              h('p', { class: 'sub' }, '手机上长按图片保存，电脑上右键另存。'),
            ),
        ),
      ),
    h(
      'section',
      { class: 'panel weapons' },
      h('h2', {}, `灵器 ${save.weapons.length}`),
      list.length
        ? h(
            'div',
            { class: 'weapon-grid' },
            ...list.map((w) =>
              weaponCard(w, () => {
                selectedWeapon = w.id;
                render();
              }),
            ),
          )
        : h('p', { class: 'sub' }, '还没有灵器。历练掉落器胚后来这里打造。'),
    ),
  );
}

// ——— 神兽录 ———
function beastsView() {
  const owned = cfg.beasts.filter((b) => save.beasts.includes(b.id)).length;
  return h(
    'div',
    { class: 'beasts' },
    h(
      'section',
      { class: 'panel beast-head' },
      h('h2', {}, `神兽录 ${owned}/${cfg.beasts.length}`),
      h(
        'p',
        { class: 'sub' },
        `神兽之灵 ${save.items.essence}。在越险的历练地，神兽之灵掉得越多。`,
      ),
    ),
    h(
      'div',
      { class: 'beast-grid' },
      ...cfg.beasts.map((beast) => {
        const has = save.beasts.includes(beast.id);
        const ratio = Math.min(1, save.items.essence / beast.cost);
        return h(
          'section',
          { class: 'panel beast' + (has ? ' owned' : '') },
          portrait(beast.species, beast.look, has ? 'lg is-beast' : 'lg locked'),
          h('h3', {}, beast.name),
          h('p', { class: 'blurb' }, beast.blurb),
          has
            ? chip('已收录', 'gold')
            : h(
                'div',
                { class: 'progress' },
                h('span', { class: 'bar' }, h('i', { style: `width:${ratio * 100}%` })),
                h('small', {}, `${Math.min(save.items.essence, beast.cost)}/${beast.cost}`),
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'primary',
                    disabled: ratio < 1,
                    onclick: () => {
                      const pet = redeemBeast(save, beast.id, tables);
                      selectedPet = pet.id;
                      persist();
                      revealPet(pet, '神兽降世');
                      render();
                    },
                  },
                  '兑换',
                ),
              ),
        );
      }),
    ),
  );
}

function render() {
  renderPurse();
  for (const button of document.querySelectorAll<HTMLButtonElement>('.tabs button')) {
    button.setAttribute('aria-selected', String(button.dataset.tab === tab));
  }
  const view = document.getElementById('view')!;
  const scroll = window.scrollY;
  view.replaceChildren(
    tab === 'adventure'
      ? adventureView()
      : tab === 'pets'
        ? petsView()
        : tab === 'forge'
          ? forgeView()
          : beastsView(),
  );
  window.scrollTo({ top: scroll });
}

async function init() {
  // 不用 worker 解码图片：打包成单文件、在受限的沙箱里打开时 worker 可能被拦。
  Assets.setPreferences({ preferWorkers: false });
  art = await loadArt();
  for (const button of document.querySelectorAll<HTMLButtonElement>('.tabs button')) {
    button.onclick = () => {
      tab = button.dataset.tab as typeof tab;
      render();
    };
  }
  // 页内二次确认：有些内嵌环境会忽略 confirm()。
  const reset = document.getElementById('reset') as HTMLButtonElement;
  let armed: ReturnType<typeof setTimeout> | undefined;
  reset.onclick = () => {
    if (!armed) {
      reset.textContent = '再点一次，清空存档';
      armed = setTimeout(() => {
        armed = undefined;
        reset.textContent = '重新开始';
      }, 3000);
      return;
    }
    clearTimeout(armed);
    armed = undefined;
    reset.textContent = '重新开始';
    save = newGame(crypto.getRandomValues(new Uint32Array(1))[0], tables);
    selectedPet = save.team[0];
    lastOutcome = undefined;
    persist();
    render();
  };
  render();
}

void init();
