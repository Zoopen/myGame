// 在 Node 中加载正式 TS 入口，验证规则可以脱离浏览器与帧计时运行。
import assert from 'node:assert/strict'
import { build } from 'vite'

const bundle = await build({
  configFile: false,
  logLevel: 'silent',
  build: { ssr: 'src/core/game.ts', write: false, target: 'es2022' },
})
const chunk = bundle.output.find((entry) => entry.type === 'chunk' && entry.isEntry)
const { createGame, fresh, serialize, deserialize } = await import(
  'data:text/javascript;base64,' + Buffer.from(chunk.code).toString('base64')
)
const game = createGame(fresh()),
  state = game.state
game.grant(0)
for (let n = 1; n <= 5; n++) {
  assert(game.washRoll('fox', () => 0.99))
  assert.equal(state.pets.fox.preview.mut, n === 5)
  assert.equal(game.washRoll('fox'), false)
  game.finishWash('fox', n === 5)
}
assert.equal(state.pets.fox.apt, 100)
assert.deepEqual(game.bondTotals(), { hp: 2, crit: 1, damage: 0, washes: 5 })
game.grant(1)
assert(game.installBook('fox', 0, 'combo'))
assert.equal(game.removeBook('fox', 0), 'combo')
assert.equal(state.bag.combo, 1)
game.grant(2)
const charm = state.charms[0]
game.wearCharm(charm, 'fox')
game.wearCharm(charm, 'turtle')
assert.equal(game.equippedCharm('fox'), undefined)
game.wearCharm(charm, null)
for (let n = 1; n <= 5; n++) {
  assert(game.reforge(charm, () => 0.99))
  assert.equal(charm.skills.length, n === 5 ? 2 : 1)
}
assert.equal(game.reforge(charm), false)
assert.equal(state.stones, 0)
for (let stage = 3; stage < 10; stage++) game.grant(stage)
for (const id of ['shroom', 'otter']) {
  assert(game.recruit(id))
  assert.equal(game.recruit(id), false)
}
assert(game.redeem())
function inventory() {
  const total = { ...state.bag }
  for (const p of Object.values(state.pets)) for (const k of p.slots) if (k) total[k]++
  return total
}
const before = inventory()
for (const [id, kind] of [
  ['fox', 'burst'],
  ['turtle', 'tank'],
  ['deer', 'spell'],
  ['otter', 'burst'],
]) {
  assert(game.applyBuild(id, kind))
  assert.deepEqual(inventory(), before)
}
assert.deepEqual(deserialize(serialize(state)).state, state)
assert.equal(deserialize(serialize(state)).migrated, false)
const original = { ...fresh(), version: 1, clears: 3, dan: 4, bag: { combo: 1 } }
delete original.charms
delete original.stones
delete original.washes
const legacy = deserialize(JSON.stringify(original))
assert(legacy.migrated)
assert.equal(legacy.state.washes, 5)
assert.equal(legacy.state.charms.length, 1)
assert.equal(legacy.state.stones, 5)
game.deploy('otter')
const b = game.newBattle(9),
  plan = game.beginRound(b, 'slash', null, () => 0.99)
assert.equal(plan.ev.find((e) => e.kind === 'hit' && e.source === 'otter').targets.length, 2)
for (const event of plan.ev) game.applyEvent(b, event)
assert.equal(game.finishRound(b, plan), 'continue')
assert(b.enemies.every((enemy) => enemy.hp < enemy.max))
// 同一宠物的两次出手之间可以有吸血和反扑。片段归属由实际产生的攻击决定。
const comboGame = createGame(fresh())
for (let stage = 0; stage <= 4; stage++) comboGame.grant(stage)
assert(comboGame.installBook('fox', 0, 'combo'))
assert(comboGame.installBook('fox', 1, 'drain'))
const duel = comboGame.newBattle(2)
duel.party.fox.hp -= 40
const sequence = comboGame.beginRound(duel, 'slash', null, () => 0.99).ev
assert.deepEqual(sequence.filter((e) => e.kind === 'hit' && e.source === 'fox').map((e) => e.combo),
  ['first', 'second'])
assert(sequence.slice(1, sequence.findIndex((e) => e.combo === 'second')).some((e) => e.move === 'counter'))
assert(sequence.some((e) => e.kind === 'heal' && e.label === '吸血'))
assert(sequence.some((e) => e.move === 'boss'))
duel.enemies[0].hp = 1
assert(comboGame.roundPlan(duel, 'slash').ev.every((e) => !e.combo))
const adds = comboGame.newBattle(8)
adds.enemies[0].hp = 0
assert(comboGame.beginRound(adds, 'slash').ev.every((e) => e.move !== 'boss'))

// 从同一份第二章进度出发。固定随机序列使洗炼保底、首次连击和三种打法可复现。
const marshSave = createGame(fresh())
for (let stage = 0; stage < 5; stage++) marshSave.grant(stage)
for (let wash = 1; wash <= 5; wash++) {
  marshSave.washRoll('fox', () => 0.99)
  marshSave.finishWash('fox', wash === 5)
}
assert(marshSave.installBook('fox', 0, 'combo'))
function playMarsh(start, switchToFox = false) {
  const g = createGame(structuredClone(marshSave.state))
  g.deploy(start)
  const battle = g.newBattle(5)
  const hits = []
  let result
  do {
    const swap = switchToFox && battle.round === 1
    const plan = g.beginRound(battle, swap ? 'swap' : 'auto', swap ? 'fox' : null, () => 0.99)
    if (battle.round === 1) assert.equal(battle.tideShell, 'closed')
    if (swap) assert(!plan.ev.some((e) => e.label === '斩击'))
    for (const e of plan.ev) {
      g.applyEvent(battle, e)
      if (e.kind === 'hit' && e.source === battle.active) hits.push(e.targets[0])
    }
    result = g.finishRound(battle, plan)
    assert(battle.round < 20)
  } while (result === 'continue')
  assert.equal(result, 'victory')
  assert.equal(g.newBattle(5).tideShell, 'closed')
  assert.equal(g.newBattle(4).tideShell, undefined)
  return { rounds: battle.round, hits }
}
const foxOnly = playMarsh('fox'), turtleOnly = playMarsh('turtle'), relay = playMarsh('turtle', true)
assert.deepEqual([foxOnly.rounds, turtleOnly.rounds, relay.rounds], [7, 4, 3])
assert(foxOnly.hits.every((hit) => hit.shellEffect === 'resist'))
assert.equal(turtleOnly.hits.filter((hit) => hit.shellEffect === 'break').length, 1)
assert.deepEqual(relay.hits.slice(0, 3).map((hit) => [hit.shellEffect, hit.n]),
  [['break', 70], ['weak', 111], ['weak', 80]])
marshSave.deploy('turtle')
const dryTurtle = marshSave.newBattle(5)
dryTurtle.party.turtle.mp = 0
assert.equal(marshSave.beginRound(dryTurtle, 'slash').ev.find((e) => e.source === 'turtle').targets[0].shellEffect, 'resist')
console.log('通过：玄潭灵龟三种打法、首次破甲、换宠行动成本与法力耗尽回退。')
console.log('通过：洗炼与重铸保底、免费拆书、跨宠护符、流派资产守恒、奇遇与结契、存档迁移、弹射回合、连击段位与首领大招。')
