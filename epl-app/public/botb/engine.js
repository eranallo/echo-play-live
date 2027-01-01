// The rules of the fight. No drawing in here, so a computer can play it thousands of times.
(function (root) {
'use strict'

const ROLE = {
  Vocals: { hp: 330, mp: 60, atk: 50, spd: 1.06 }, Guitar: { hp: 320, mp: 50, atk: 57, spd: 1 }, Bass: { hp: 400, mp: 46, atk: 50, spd: 0.93 },
  Drums: { hp: 365, mp: 42, atk: 60, spd: 0.97 }, Visuals: { hp: 285, mp: 72, atk: 46, spd: 1.12 },
}
// m: strength, x: number of hits, w: what else it does
const SKILLS = {
  james: [{ n: 'Stage Jump', tag: 'Big damage', c: 9, m: 2, fx: 'slam', d: 'Leaps off the riser. Big damage.' }, { n: 'Pump Up', tag: 'Heals everyone', c: 14, w: 'healAll', v: 0.3, fx: 'heal', d: 'Heals the whole band.' }],
  paul: [{ n: 'Lightning Strap', tag: 'Big damage', c: 10, m: 2.1, fx: 'bolt', d: 'Calls down lightning. Big damage.' }, { n: 'Flying V', tag: 'Lowers guard', c: 11, m: 1.4, w: 'weak', fx: 'slash', d: 'Lowers the boss’s guard.' }],
  evan: [{ n: 'Hair Whip', tag: 'Hits twice', c: 9, m: 1.05, x: 2, fx: 'hair', d: 'Hits twice.' }, { n: 'Band Meeting', tag: 'Speeds up band', c: 13, w: 'haste', fx: 'shout', d: 'Everyone’s turn comes sooner.' }],
  kevin: [{ n: 'Low End', tag: 'Slows the boss', c: 9, m: 1.5, w: 'slow', fx: 'ring', d: 'Shakes the boss. Slows their turn.' }, { n: 'Locked In', tag: 'Guards everyone', c: 12, w: 'guardAll', fx: 'shield', d: 'The band takes half damage once.' }],
  irfan: [{ n: 'Big Fill', tag: 'Hits four times', c: 9, m: 0.56, x: 4, fx: 'drum', d: 'Hits four times.' }, { n: 'Count It In', tag: 'Band hits harder', c: 11, w: 'buff', v: 5, fx: 'shout', d: 'Next five moves hit harder.' }],
  josh: [{ n: 'Scream', tag: 'Big damage', c: 10, m: 2.05, fx: 'ring', d: 'Point blank. Big damage.' }, { n: 'Stare Down', tag: 'Stuns the boss', c: 20, w: 'stun', fx: 'eye', d: 'The boss loses a turn.' }],
  kenny: [{ n: 'Polyrhythm', tag: 'Hits three times', c: 9, m: 0.72, x: 3, fx: 'drum', d: 'Hits three times.' }, { n: 'Double Kick', tag: 'Slows the boss', c: 10, m: 1.5, w: 'slow', fx: 'ring', d: 'Hits hard. Slows the boss.' }],
  patrick: [{ n: 'Laser Show', tag: 'Big damage', c: 10, m: 2.1, fx: 'laser', d: 'Every beam at once. Big damage.' }, { n: 'Mood Lighting', tag: 'Heals everyone', c: 15, w: 'healDim', v: 0.24, fx: 'heal', d: 'Heals the band. Softens the next hit.' }],
  aaron: [{ n: 'Belt It Out', tag: 'Big damage', c: 9, m: 2, fx: 'notes', d: 'The big note. Big damage.' }, { n: 'Big Chorus', tag: 'Heals everyone', c: 14, w: 'healAll', v: 0.3, fx: 'heal', d: 'Heals the whole band.' }],
  matt: [{ n: 'Fuzz Pedal', tag: 'Big damage', c: 11, m: 2.2, fx: 'slash', d: 'Everything on ten. Big damage.' }, { n: 'Tele Twang', tag: 'Lowers guard', c: 10, m: 1.4, w: 'weak', fx: 'notes', d: 'Lowers the boss’s guard.' }],
  michael: [{ n: 'Barn Burner', tag: 'Hits three times', c: 9, m: 0.72, x: 3, fx: 'drum', d: 'Hits three times.' }, { n: 'Rally', tag: 'Heals one', c: 9, w: 'healOne', v: 0.6, fx: 'heal', d: 'Heals one bandmate a lot.' }],
}
const NAME = { james: 'James', paul: 'Paul', evan: 'Evan', kevin: 'Kevin', irfan: 'Irfan', josh: 'Josh', kenny: 'Kenny', patrick: 'Patrick', aaron: 'Aaron', matt: 'Matt', michael: 'Michael' }

const BANDS = {
  slgn: { name: 'So Long Goodnight', color: '#ff3d8b', alt: '#35b6ff', up: 1, who: [['james', 'Vocals'], ['paul', 'Guitar'], ['evan', 'Guitar'], ['kevin', 'Bass'], ['irfan', 'Drums']], encore: 'Singalong', about: 'The whole room sings. Big damage, and it heals the band.' },
  jambi: { name: 'Jambi', color: '#8fe3d0', alt: '#b58cff', up: 0.92, who: [['josh', 'Vocals'], ['evan', 'Guitar'], ['kevin', 'Bass'], ['kenny', 'Drums'], ['patrick', 'Visuals']], encore: 'Odd Time Signature', about: 'The boss counts to four, trips over seven and loses two turns.' },
  elite: { name: 'Elite', color: '#52c96b', alt: '#d6ffdc', up: 1.25, who: [['james', 'Vocals'], ['evan', 'Guitar'], ['kevin', 'Bass'], ['kenny', 'Drums']], encore: 'Wall of Sound', about: 'The hardest single hit in the game.' },
  beldings: { name: 'The Dick Beldings', color: '#ffe02e', alt: '#ff1fa8', up: 1, who: [['aaron', 'Vocals'], ['matt', 'Guitar'], ['paul', 'Guitar'], ['evan', 'Bass'], ['michael', 'Drums']], encore: 'Nostalgia', about: 'The boss forgets why they’re mad. Refills the band’s MP.' },
}

const BOSSES = [
  { id: 'heckler', name: 'The Heckler', room: 'bar', place: 'Set 1: The dive bar', hp: 860, atk: 110, spd: 1.52, hello: '“My cousin’s band is better than you!”', bye: '“...okay, that one was pretty good.”',
    moves: [{ n: 'Spilled Drink', k: 'one', m: 1.5, fx: 'splash' }, { n: '“You Guys Suck!”', k: 'all', m: 0.72, fx: 'ring' }, { n: 'Foam Finger', k: 'one', m: 1.9, fx: 'slam' }] },
  { id: 'freebird', name: 'The “Free Bird” Guy', room: 'patio', place: 'Set 2: The patio', hp: 1250, atk: 127, spd: 1.63, hello: '“FREE BIIIIIRD!”', bye: '“So... no Free Bird?”',
    moves: [{ n: '“Free Bird!”', k: 'all', m: 0.85, fx: 'fire' }, { n: 'Lighter Wave', k: 'heal', m: 0.07, fx: 'heal' }, { n: 'Yells It Again', k: 'charge', fx: 'shout' }, { n: 'Talon Swipe', k: 'one', m: 1.8, fx: 'slash' }] },
  { id: 'fuse', name: 'The Blown Fuse', room: 'club', place: 'Set 3: The club', hp: 1680, atk: 142, spd: 1.79, hello: 'Somebody plugged the fog machine into the PA.', bye: 'Power’s back. Nobody touch anything.',
    moves: [{ n: 'Power Surge', k: 'one', m: 1.9, fx: 'bolt' }, { n: 'Blackout', k: 'mute', m: 0.45, fx: 'dark' }, { n: 'Sixty Cycle Hum', k: 'all', m: 0.88, fx: 'ring' }] },
  { id: 'curfew', name: 'The Curfew', room: 'theater', place: 'Set 4: The theater', hp: 2410, atk: 159, spd: 1.90, hello: '“Two minutes. Then I pull the plug.”', bye: '“...fine. One more song.”',
    moves: [{ n: 'Flashlight', k: 'mute1', m: 1.5, fx: 'beam' }, { n: 'Last Call', k: 'all', m: 0.92, fx: 'ring' }, { n: 'Pull the Plug', k: 'hype', m: 1.5, fx: 'dark' }] },
]

const ITEMS = {
  water: { n: 'Water', d: 'Heals one person', w: 'healOne', v: 0.5 },
  pizza: { n: 'Green Room Pizza', d: 'Heals the whole band', w: 'healAll', v: 0.38 },
  drink: { n: 'Energy Drink', d: 'Gets one person back up', w: 'revive', v: 0.55 },
}
const PERKS = [
  { id: 'dmg', n: 'Fresh Strings', d: 'Everyone hits 15% harder.' }, { id: 'hp', n: 'Real Food', d: 'Everyone gets 20% more HP.' },
  { id: 'spd', n: 'Easy Load-In', d: 'Turns come 12% sooner.' }, { id: 'beat', n: 'New In-Ears', d: 'On-beat hits are easier to land and hit harder.' },
  { id: 'items', n: 'Merch Money', d: 'Two waters, a pizza and an energy drink.' }, { id: 'hype', n: 'Hot Opener', d: 'Start every set with the crowd half hyped.' },
]

const rnd = (a, b) => a + Math.random() * (b - a)
const pick = a => a[Math.floor(Math.random() * a.length)]

function newRun(band) { return { band, stage: 0, perks: {}, items: { water: 2, pizza: 1, drink: 2 }, stats: { beats: 0, tries: 0, downs: 0, encores: 0, ms: 0 } } }

function startFight(run) {
  const b = BANDS[run.band], n = k => run.perks[k] || 0, B = BOSSES[run.stage]
  const party = b.who.map(([id, role]) => {
    const r = ROLE[role], max = Math.round(r.hp * b.up * (1 + 0.2 * n('hp')))
    return { id, role, name: NAME[id], max, hp: max, mmax: r.mp, mp: r.mp, atk: r.atk * b.up * (1 + 0.15 * n('dmg')), spd: r.spd * (1 + 0.12 * n('spd')), gauge: rnd(0.25, 0.8), guard: false, muted: 0, up: true }
  })
  return { run, party, boss: { ...B, max: B.hp, gauge: 0.1, stun: 0, weak: 0, dim: 0, charge: false, turn: 0, count: 0 }, hype: n('hype') ? 50 : 0, buff: 0, over: null }
}

const RATE = 0.52 // how much of a turn fills each second
// Move time forward. Returns whoever is ready to act, or null.
function tick(S, dt) {
  if (S.over) return null
  S.party.forEach(p => { if (p.up) p.gauge = Math.min(1, p.gauge + dt * RATE * p.spd) })
  S.boss.gauge = Math.min(1, S.boss.gauge + dt * RATE * S.boss.spd)
  const i = S.party.findIndex(p => p.up && p.gauge >= 1)
  if (i >= 0) return i
  return S.boss.gauge >= 1 ? 'boss' : null
}

const alive = S => S.party.map((p, i) => i).filter(i => S.party[i].up)
const hypeUp = (S, n) => { S.hype = Math.max(0, Math.min(100, S.hype + n)) }

function hitBoss(S, out, n) {
  const b = S.boss
  n = Math.round(n * rnd(0.92, 1.08) * (b.weak > 0 ? 1.35 : 1) * (S.buff > 0 ? 1.25 : 1))
  b.hp = Math.max(0, b.hp - n); out.push({ t: 'hit', on: 'boss', n })
  if (!b.hp) S.over = 'win'
}
function hitOne(S, out, i, n) {
  const p = S.party[i], b = S.boss
  n = Math.round(n * rnd(0.9, 1.1) * (b.dim > 0 ? 0.55 : 1) * (p.guard ? 0.5 : 1)); p.guard = false
  p.hp = Math.max(0, p.hp - n); out.push({ t: 'hit', on: i, n }); hypeUp(S, 3)
  if (!p.hp) { p.up = false; p.gauge = 0; p.muted = 0; S.run.stats.downs++; out.push({ t: 'ko', on: i }) }
  if (!alive(S).length) S.over = 'lose'
}
const heal = (S, out, i, n) => { const p = S.party[i]; if (!p.up) return; n = Math.min(p.max - p.hp, Math.round(n)); p.hp += n; out.push({ t: 'heal', on: i, n }) }

function effect(S, out, w, v, target) {
  const b = S.boss
  if (w === 'healAll' || w === 'healDim') alive(S).forEach(i => heal(S, out, i, S.party[i].max * v))
  if (w === 'healDim') b.dim = 1
  if (w === 'healOne') heal(S, out, target, S.party[target].max * v)
  if (w === 'revive') { const p = S.party[target]; p.up = true; p.hp = Math.round(p.max * v); p.gauge = 0.3; out.push({ t: 'up', on: target }) }
  if (w === 'weak') { b.weak = 3; out.push({ t: 'say', on: 'boss', s: 'Guard down' }) }
  if (w === 'slow') { b.gauge = Math.max(0, b.gauge - 0.45); out.push({ t: 'say', on: 'boss', s: 'Slowed' }) }
  if (w === 'stun') { b.stun = Math.max(b.stun, 1); out.push({ t: 'say', on: 'boss', s: 'Stunned' }) }
  if (w === 'haste') S.party.forEach((p, i) => { if (p.up && i !== target) { p.gauge = Math.min(1, p.gauge + 0.55); out.push({ t: 'say', on: i, s: 'Ready' }) } })
  if (w === 'guardAll') alive(S).forEach(i => { S.party[i].guard = true; out.push({ t: 'say', on: i, s: 'Guard' }) })
  if (w === 'buff') { S.buff = v + 1; out.push({ t: 'say', on: target, s: 'Louder' }) }
}

// cmd: {k:'play', beat}, {k:'skill', s}, {k:'item', id, target}, {k:'tune'}, {k:'encore'}
function act(S, i, cmd) {
  const p = S.party[i], out = [], st = S.run.stats
  p.gauge = 0; p.guard = false
  if (cmd.k === 'play') {
    const extra = 1.5 + 0.2 * (S.run.perks.beat || 0)
    hitBoss(S, out, p.atk * (cmd.beat ? extra : 1)); hypeUp(S, cmd.beat ? 13 : 7); p.mp = Math.min(p.mmax, p.mp + 2)
    st.tries++; if (cmd.beat) st.beats++
  } else if (cmd.k === 'skill') {
    const s = SKILLS[p.id][cmd.s]; p.mp -= s.c
    for (let h = 0; h < (s.m ? s.x || 1 : 0) && !S.over; h++) hitBoss(S, out, p.atk * s.m)
    if (s.w && !S.over) effect(S, out, s.w, s.v, s.w === 'healOne' ? cmd.target : i)
    hypeUp(S, 7)
  } else if (cmd.k === 'item') {
    const it = ITEMS[cmd.id]; S.run.items[cmd.id]--; effect(S, out, it.w, it.v, cmd.target)
  } else if (cmd.k === 'tune') {
    const n = Math.min(p.mmax - p.mp, Math.round(p.mmax * 0.4)); p.mp += n; p.guard = true; out.push({ t: 'mp', on: i, n })
  } else if (cmd.k === 'encore') {
    S.hype = 0; st.encores++
    const pow = alive(S).reduce((a, j) => a + S.party[j].atk, 0), band = S.run.band
    if (band === 'slgn') { hitBoss(S, out, pow * 2); if (!S.over) effect(S, out, 'healAll', 0.4) }
    if (band === 'jambi') { hitBoss(S, out, pow * 2.1); S.boss.stun = 2; S.boss.count = 0; out.push({ t: 'say', on: 'boss', s: 'Lost count' }) }
    if (band === 'elite') { hitBoss(S, out, pow * 3.1) }
    if (band === 'beldings') { hitBoss(S, out, pow * 2.1); S.boss.stun = 1; alive(S).forEach(j => { const q = S.party[j], n = q.mmax - q.mp; q.mp = q.mmax; if (n) out.push({ t: 'mp', on: j, n }) }); if (!S.over) effect(S, out, 'healAll', 0.12) }
  }
  if (p.muted > 0) p.muted--
  if (S.buff > 0) S.buff--
  return out
}

function bossAct(S) {
  const b = S.boss, out = []; b.gauge = 0; b.turn++
  if (b.weak > 0) b.weak--
  if (b.stun > 0) { b.stun--; return { move: null, out } }
  let mv
  if (b.id === 'curfew' && b.hp < b.max * 0.45) {
    if (!b.count) { b.count = 3; return { move: { n: '“Three minutes!”', k: 'count', fx: 'shout' }, out } }
    b.count--
    if (!b.count) mv = { n: 'Lights Up', k: 'all', m: 1.75, fx: 'flash' }
  }
  if (!mv) {
    const ok = b.moves.filter(m => !(m.k === 'heal' && b.hp > b.max * 0.75) && !(m.k === 'charge' && b.charge) && !(m.k === 'hype' && S.hype < 30) && !(m.n === b.last && ['mute', 'heal', 'charge'].includes(m.k)))
    mv = pick(ok)
  }
  b.last = mv.n
  const who = alive(S), pow = b.atk * (b.charge ? 1.8 : 1)
  if (mv.k === 'heal') { const n = Math.round(b.max * mv.m); b.hp = Math.min(b.max, b.hp + n); out.push({ t: 'heal', on: 'boss', n }) }
  else if (mv.k === 'charge') { b.charge = true; out.push({ t: 'say', on: 'boss', s: 'Getting louder' }); return { move: mv, out } }
  else {
    const list = mv.k === 'all' || mv.k === 'mute' ? who : [pick(who)]
    list.forEach(i => { hitOne(S, out, i, pow * mv.m); if ((mv.k === 'mute' || mv.k === 'mute1') && S.party[i].up) { S.party[i].muted = 1; out.push({ t: 'say', on: i, s: 'No skills' }) } })
    if (mv.k === 'hype') { hypeUp(S, -35); out.push({ t: 'say', on: 'boss', s: 'Hype down' }) }
    b.charge = false
  }
  if (b.dim > 0) b.dim--
  return { move: mv, out, target: undefined }
}

function addPerk(run, id) { run.perks[id] = (run.perks[id] || 0) + 1; if (id === 'items') { run.items.water += 2; run.items.pizza++; run.items.drink++ } }
function offerPerks(run) { const a = PERKS.filter(p => !(p.id === 'hype' && run.perks.hype)).sort(() => Math.random() - 0.5); return a.slice(0, 3).map(p => p.id) }

root.Engine = { ROLE, SKILLS, NAME, BANDS, BOSSES, ITEMS, PERKS, newRun, startFight, tick, act, bossAct, addPerk, offerPerks, alive }
if (typeof module !== 'undefined') module.exports = root.Engine
})(typeof globalThis !== 'undefined' ? globalThis : this)
