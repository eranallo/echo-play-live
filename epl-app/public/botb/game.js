// The show: scenes, camera, attacks, menus. The rules live in engine.js.
"use strict";
(() => {
  const { add, sub, mul, dot, cross, norm, mix, clamp, lerp } = B3, E = Engine, $ = s => document.querySelector(s), FX = Stage.fx;
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), ease = t => t * t * (3 - 2 * t), rnd = (a, b) => a + Math.random() * (b - a), hex = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16) / 255);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  let W = 1, H = 1, tall = false, dpr = 1, clock = 0, last = 0, epoch = 0, speed = 1, tasks = [], tweens = [], actors = [], run = null, S = null, party = [], boss = null, show = null, hype = .25, hypeTo = .25, mode = 'title', ticking = null, paused = false, keys = false, running = false;
  const inset = { t: 0, b: 0, l: 0 };

  // ---- time: everything waits on the picture's own clock, so a hidden tab simply pauses
  const wait = s => new Promise(ok => tasks.push({ at: clock + s, ok })), later = (s, f) => tasks.push({ at: clock + s, ok: f });
  const tween = (d, f) => new Promise(ok => tweens.push({ t: 0, d, f, ok }));
  function reset() { epoch++; tasks = []; tweens = []; ticking = null; parts.length = lines.length = 0; $('#pops').textContent = ''; ring.off(); return epoch; }

  // ---- people
  const actor = (m, pos, yaw, size, n) => ({ m, id: m.id, pos: pos.slice(), home: pos.slice(), yaw, hy: yaw, size, n, q: Rig.pose(m.id, 'idle'), a: null, t: 1, d: .1, k: 'idle', y: 0, tint: [1, 1, 1, 0], gone: 0, kick: 0, h: 1.62 * size });
  function pose(A, k, d = .2, t = 0) { A.a = A.q; A.b = Rig.pose(A.m.id, k, t); A.t = 0; A.d = d; A.k = k; }
  const move = (A, to, d, up = 0) => { const a = A.pos.slice(); return tween(d, t => { A.pos = mix(a, to, ease(t)); A.y = Math.sin(Math.PI * t) * up; }); };
  const rest = i => { const p = S.party[i], A = party[i]; const k = disp[i].down ? 'ko' : disp[i].hp < p.max * .25 ? 'kneel' : 'idle'; if (A.k !== k) pose(A, k, k === 'ko' ? .45 : .28); };

  // ---- camera: each shot is worked out from who has to be in it
  const cam = { c: { eye: [0, 2, 8], at: [0, 1, 0], f: .7 }, a: null, b: null, t: 1, d: 1, fn: null, s: 0, shake: 0 };
  const box = (A, lo = 0, w = .46) => { const p = A.home, r = w * A.size; return [[p[0] - r, lo, p[2]], [p[0] + r, lo, p[2]], [p[0] - r, A.h, p[2]], [p[0] + r, A.h, p[2]], [p[0], A.h, p[2] + r], [p[0], lo, p[2] + r]]; };
  function fit(pts, dir, pad = .08, f = .60) {
    const hh = Math.max(80, H - inset.t - inset.b), ar = (W - inset.l) / hh, z = norm(dir), r = norm(cross([0, 1, 0], z)), u = cross(z, r); let at, eye;
    for (let k = 0; k < 9; k++) {
      const ty = Math.tan(f / 2) * (1 - pad), tx = Math.tan(f / 2) * ar * (1 - pad); at = mul(pts.reduce(add, [0, 0, 0]), 1 / pts.length); let D = 1;
      for (let n = 0; n < 7; n++) { const q = pts.map(p => { const v = sub(p, at); return [dot(v, r), dot(v, u), dot(v, z)]; }); D = .6; for (const [x, y, e] of q) D = Math.max(D, Math.abs(x) / tx + e, Math.abs(y) / ty + e); let a = 9, b = -9, c = 9, d = -9; for (const [x, y, e] of q) { const X = x / (D - e), Y = y / (D - e); a = Math.min(a, X); b = Math.max(b, X); c = Math.min(c, Y); d = Math.max(d, Y); } at = add(at, add(mul(r, (a + b) / 2 * D), mul(u, (c + d) / 2 * D))); }
      eye = add(at, mul(z, D)); if (Math.abs(eye[0]) < 7.5 && eye[2] < 8.4 && eye[1] < 4.7) break; f *= 1.13;
    } eye[1] = Math.max(.35, eye[1]); return { eye, at, f };
  }
  const SHOT = {
    wide: () => fit([...party.flatMap(A => box(A)), ...box(boss, 0, .66)], tall ? [-.78, .50, .80] : [-.16, .36, 1], .04),
    duo: A => fit([...box(A), ...box(boss)], tall ? [-.95, .42, .62] : [-.62, .24, .86], .10),
    near: (A, dy = .1) => { const f = [Math.sin(A.hy), 0, Math.cos(A.hy)]; return fit(box(A, A.h * .34, .40), [f[0] * .9, dy, f[2] + .42], .06); },
    boss: () => { const f = [Math.sin(boss.hy), 0, Math.cos(boss.hy)]; return fit(box(boss, boss.h * .12, .44), [f[0] * .8, .03, f[2] + .30], .08); },
    band: (a = .35, y = .16) => fit(party.flatMap(A => box(A)), [a, y, 1], .05),
  };
  function cut(s) { cam.c = s; cam.a = cam.b = null; cam.fn = null; cam.s = 0; }
  function glide(s, d = .5) { if (calm.matches) return cut(s); cam.a = cam.c; cam.b = s; cam.t = 0; cam.d = d; cam.fn = null; }
  const orbit = f => { cam.fn = f; cam.a = null; cam.s = 0; };
  let want = null; // the shot to rebuild when the window changes size
  const shot = (f, d) => { want = f; d ? glide(f(), d) : cut(f()); };
  const shake = n => { if (!calm.matches) cam.shake = Math.max(cam.shake, n); };

  // ---- sparks, notes, bolts
  const parts = [], lines = [];
  const puff = (tex, p, o = {}) => parts.push({ tex, p: p.slice(), v: o.v || [0, 0, 0], g: o.g || 0, s: o.s ?? .3, e: o.e ?? o.s ?? .3, h: o.h || 1, c: o.c || [1, 1, 1], a: o.a ?? 1, r: o.r || 0, w: o.w || 0, t: -(o.wait || 0), d: o.d || .5 });
  const burst = (p, n, c, o = {}) => { for (let i = 0; i < n; i++) { const a = rnd(0, 6.28), b = rnd(-.5, 1.2), v = rnd(.8, 2.8) * (o.k || 1); puff(i % 3 ? FX.glow : FX.star, p, { v: [Math.cos(a) * v, Math.sin(b) * v + .6, Math.sin(a) * v], g: -3.2, s: rnd(.10, .26) * (o.k || 1), e: .02, c: Array.isArray(c[0]) ? c[i % c.length] : c, d: rnd(.35, .8), w: rnd(-6, 6) }); } };
  const fly = (tex, a, b, d, o = {}) => puff(tex, a, { ...o, v: mul(sub(b, a), 1 / d), d });
  const beam = (a, b, c, d = .3, w = .2) => lines.push({ a, b, c, d, w, t: 0 });
  const chest = A => [A.pos[0], A.pos[1] + A.y + A.h * .55, A.pos[2]], head = A => [A.pos[0], A.pos[1] + A.y + A.h + .12, A.pos[2]];
  function drawFx(dt) {
    const by = new Map(), eye = GL.eye; for (let i = parts.length - 1; i >= 0; i--) { const q = parts[i]; q.t += dt; if (q.t < 0) continue; if (q.t >= q.d) { parts.splice(i, 1); continue; } const k = q.t / q.d; q.v[1] += q.g * dt; q.p = add(q.p, mul(q.v, dt)); q.r += q.w * dt; const s = lerp(q.s, q.e, 1 - (1 - k) ** 2); if (!by.has(q.tex)) by.set(q.tex, []); Stage.bill(by.get(q.tex), q.p, s, s * q.h, q.c, q.a * Math.min(1, (1 - k) * 2.2), q.r); }
    for (let i = lines.length - 1; i >= 0; i--) { const q = lines[i]; q.t += dt; if (q.t >= q.d) { lines.splice(i, 1); continue; } const d = sub(q.b, q.a), sd = norm(cross(d, sub(eye, q.a))), k = 1 - q.t / q.d; if (!by.has(FX.glow)) by.set(FX.glow, []); for (const [w, c, a] of [[q.w * 2.6, q.c, .5], [q.w, q.c, 1], [q.w * .35, [1, 1, 1], 1]]) { const o = mul(sd, w * (.4 + .6 * k)), C = [c[0] * a * k, c[1] * a * k, c[2] * a * k, a * k], A = sub(q.a, o), B = sub(q.b, o), G = add(q.b, o), D = add(q.a, o); by.get(FX.glow).push(...A, .5, 0, ...C, ...B, .5, 0, ...C, ...G, .5, 1, ...C, ...A, .5, 0, ...C, ...G, .5, 1, ...C, ...D, .5, 1, ...C); } }
    for (const [t, a] of by) Stage.flush(t, a, 'add');
  }
  function flash(c = '#fff', a = .5, d = .3) { if (calm.matches) return; const f = $('#flash'); f.style.background = c; f.getAnimations().forEach(x => x.cancel()); f.animate([{ opacity: a }, { opacity: 0 }], { duration: d * 1000, easing: 'ease-out' }); }
  const dim = (on) => { $('#dim').style.opacity = on ? '.55' : '0'; };
  function pop(p, text, cls = '') { const q = GL.project(p); if (!q) return; const e = el('b', 'pop ' + cls, text); e.style.left = clamp(q[0] * W, 40, W - 40) + 'px'; e.style.top = clamp(q[1] * H, 74, H - inset.b - 10) + 'px'; $('#pops').append(e); setTimeout(() => e.remove(), 1150); }

  // ---- the frame
  let slow = 0, frames = 0;
  function frame(ms) {
    if (!running) return; requestAnimationFrame(frame); const raw = Math.min(.05, (ms - last) / 1000 || .016); last = ms; if (paused || !show) return; const dt = raw * speed; clock += dt;
    if (++frames > 40) { slow = slow * .95 + raw * .05; if (slow > .027 && dpr > 1 && frames > 120) { dpr = Math.max(1, dpr * .8); frames = 41; slow = .016; size(); } }
    for (let i = tweens.length - 1; i >= 0; i--) { const w = tweens[i]; w.t = Math.min(1, w.t + dt / w.d); w.f(w.t); if (w.t >= 1) { tweens.splice(i, 1); w.ok(); } }
    const due = tasks.filter(t => t.at <= clock); if (due.length) { tasks = tasks.filter(t => t.at > clock); due.forEach(t => t.ok()); }
    if (ticking) { const r = E.tick(S, dt * 1.25); gauges(); if (r !== null) { const f = ticking; ticking = null; f(r); } }
    const beat = Snd.beat(clock), groove = Snd.pos(clock) * 6.2832 / 3.1; hype += (hypeTo - hype) * Math.min(1, dt * 2.5);
    for (const A of actors) { if (A.a) { A.t = Math.min(1, A.t + dt / A.d); A.q = Rig.blend(A.a, A.b, A.d < .12 ? 1 - (1 - A.t) ** 2 : ease(A.t)); if (A.t >= 1) { A.q = A.b; A.a = null; } } A.tint[3] = Math.max(0, A.tint[3] - dt * 3.4); A.kick *= Math.exp(-9 * dt); const d = A === boss ? 1 : -1; Rig.solve(A.m, Rig.alive(A.m.id, A.q, groove, A.n * .12, A.k === 'ko' ? 0 : A.k === 'kneel' ? .5 : 1), [A.pos[0] + d * A.kick, A.pos[1] + A.y, A.pos[2]], A.yaw, dt, A.size); }
    if (cam.fn) { cam.s += dt; cam.c = cam.fn(cam.s); } else if (cam.b) { cam.t = Math.min(1, cam.t + dt / cam.d); const t = ease(cam.t), a = cam.a, b = cam.b; cam.c = { eye: mix(a.eye, b.eye, t), at: mix(a.at, b.at, t), f: lerp(a.f, b.f, t) }; if (cam.t >= 1) cam.b = null; }
    let { eye, at, f } = cam.c; const sw = calm.matches ? 0 : Math.sin(clock * .45) * .035, d = sub(eye, at); eye = add(at, [d[0] * Math.cos(sw) + d[2] * Math.sin(sw), d[1], d[2] * Math.cos(sw) - d[0] * Math.sin(sw)]); if (cam.shake > .002) { cam.shake *= Math.exp(-8 * dt); const k = cam.shake; eye = add(eye, [rnd(-k, k), rnd(-k, k), 0]); at = add(at, [rnd(-k, k) * .6, rnd(-k, k) * .6, 0]); }
    const hh = Math.max(80, H - inset.t - inset.b); GL.camera(eye, at, 2 * Math.atan(Math.tan(f / 2) * H / hh), 1 - 2 * (inset.t + hh / 2) / H, inset.l / W); Stage.face(eye, at); GL.clear(show.V.sky); Stage.drawBack(clock, beat, hype); const on = actors.filter(A => !A.hide && A.gone < 1);
    Stage.shadows(on.map(A => ({ p: [A.pos[0], 0, A.pos[2]], w: (A === boss ? .85 : .62) * (1 - A.y * .2), a: (1 - A.gone) * (1 - Math.min(.7, A.y * .35)) }))); for (const A of on) GL.person(A.m, show.V.P, { tint: A.tint, gone: A.gone }); drawFx(dt); Stage.drawFront(clock, beat, hype); follow();
  }
  function size() { const c = $('#c'); W = innerWidth; H = innerHeight; tall = W / H < .95; c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); GL.size(c.width, c.height); document.body.classList.toggle('tall', tall); }
  function relayout() { size(); measure(); if (mode === 'fight' && S) { place(); if (want) cut(want()); } else if (want && !cam.fn) cut(want()); }
  function measure() { inset.l = 0; if (mode === 'fight') { inset.b = $('#panel').offsetHeight * (tall ? 1 : .42) + 6; inset.t = $('#top').offsetHeight + 4; } else if (mode === 'title') { inset.t = H * (tall ? .30 : .43); inset.b = H * (tall ? .17 : .15); } else if (mode === 'bands') { inset.t = $('#bandTop')?.offsetHeight || 90; const P = $('#bandPick'); inset.b = tall ? P.offsetHeight : H * .05; if (!tall) inset.l = P.offsetLeft + P.offsetWidth; } else { inset.t = 0; inset.b = 0; } }

  // ---- the closing ring. Tap as it meets the gold one.
  const ring = { at: 0, ok: null, off() { this.ok = null; $('#ring').hidden = true; }, ask() { const d = Snd.nextBeat(.66, clock); this.t0 = performance.now(); this.at = this.t0 + d * 1000; $('#ring').hidden = false; return new Promise(ok => { this.ok = ok; }); }, tap() { if (!this.ok) return false; const err = (performance.now() - this.at) / 1000, w = (run.perks.beat ? .185 : .125); this.done(Math.abs(err) < w, err); return true; }, done(hit, err) { const f = this.ok; this.off(); f({ hit, err }); } };
  function follow() { // things in the page that ride along with the picture
    if (ring.ok) { const q = GL.project(chest(boss)), n = performance.now(), k = Math.max(0, (ring.at - n) / (ring.at - ring.t0)), r = $('#ring'); if (q) { r.style.transform = `translate(${q[0] * W}px,${q[1] * H}px)`; r.firstElementChild.style.transform = `scale(${1 + k * 2.4})`; r.firstElementChild.style.opacity = String(1 - k * .5); } if (n > ring.at + 190) ring.done(false, 9); }
    const c = $('#cursor'); if (turn >= 0 && mode === 'fight') { const q = GL.project(head(party[turn])); c.hidden = !q; if (q) c.style.transform = `translate(${q[0] * W}px,${q[1] * H - 6 - Math.abs(Math.sin(clock * 4)) * 5}px)`; } else c.hidden = true;
  }

  // ---- fight display
  let disp = [], turn = -1, rows = [];
  function hud() { const P = $('#party'); P.textContent = ''; const h = el('div', 'row heads'); ['Name', 'HP', 'MP', 'Time'].forEach(t => h.append(el('span', '', t))); P.append(h); disp = S.party.map(p => ({ hp: p.hp, mp: p.mp, down: false })); rows = S.party.map(p => { const r = el('div', 'row'), n = el('span', 'nm', p.name), a = el('span', 'hp'), b = el('span', 'mp'), g = el('span', 'atb'), f = el('i'); g.append(f); r.append(n, a, b, g); P.append(r); return { r, n, a, b, f, g }; }); $('#bossName').textContent = S.boss.name; $('#place').textContent = tall ? `Set ${run.stage + 1} of 4` : E.BOSSES[run.stage].place; draw(); }
  function draw() { S.party.forEach((p, i) => { const d = disp[i], r = rows[i]; r.a.textContent = Math.max(0, d.hp); r.b.textContent = d.mp; r.r.className = 'row' + (d.down ? ' down' : d.hp < p.max * .25 ? ' low' : '') + (i === turn ? ' now' : '') + (p.guard ? ' guard' : '') + (p.muted ? ' mute' : ''); }); $('#bossHp').style.transform = `scaleX(${clamp(bossHp / S.boss.max)})`; const h = Math.round(S.hype); $('#hypeBar').style.transform = `scaleX(${h / 100})`; $('#hype').classList.toggle('full', h >= 100); $('#hypeText').textContent = h >= 100 ? 'Encore ready' : 'Hype'; hypeTo = .15 + .85 * h / 100; const b = S.boss, t = []; if (b.stun) t.push('Stunned'); if (b.weak) t.push('Guard down'); if (b.dim) t.push('Softened'); if (b.charge) t.push('Getting louder'); if (b.count) t.push(`Lights up in ${b.count}`); $('#bossNote').textContent = t.join(' · '); }
  const gauges = () => S.party.forEach((p, i) => { rows[i].f.style.transform = `scaleX(${p.gauge})`; rows[i].g.classList.toggle('full', p.gauge >= 1); });
  let bossHp = 0, msgT = 0; function say(text, hold = 1.5, who = '') { const m = $('#msg'); m.textContent = ''; if (who) m.append(el('small', '', who)); m.append(el('span', '', text)); m.classList.add('on'); const k = ++msgT; if (hold) later(hold, () => { if (k === msgT) m.classList.remove('on'); }); }
  const hush = () => { msgT++; $('#msg').classList.remove('on'); };
  function sync() { S.party.forEach((p, i) => { disp[i] = { hp: p.hp, mp: p.mp, down: !p.up }; rest(i); }); bossHp = S.boss.hp; draw(); gauges(); }

  // ---- menus. Time stands still while one is open.
  let answer = null; function menu(list, two) { const m = $('#cmds'); m.textContent = ''; m.className = 'win' + (two ? ' two' : ''); for (const o of list) { const b = el('button', o.cls || ''); b.type = 'button'; b.disabled = !!o.off; const t = el('span', 'l', o.label); b.append(t); if (o.cost != null) b.append(el('span', 'c', o.cost)); if (o.tag) b.append(el('small', '', o.tag)); b.onclick = e => { e.stopPropagation(); Snd.fx(o.back ? 'back' : 'pick'); o.go(); }; m.append(b); } if (keys) m.querySelector('button:not(:disabled)')?.focus(); }
  const idleMenu = () => { const m = $('#cmds'); m.className = 'win quiet'; };
  const choose = i => new Promise(ok => {
    const p = S.party[i], it = run.items, done = c => { answer = null; turn = -1; $('#encore').hidden = true; idleMenu(); draw(); ok(c); }; turn = i; answer = done; draw(); Snd.fx('ready');
    const who = (f, c) => menu([...S.party.map((q, j) => ({ q, j })).filter(x => f(x.q)).map(({ q, j }) => ({ label: q.name, tag: q.up ? `${q.hp} of ${q.max}` : 'Down', go: () => done({ ...c, target: j }) })), { label: 'Back', back: 1, cls: 'back', go: main }], true);
    const items = () => menu([...Object.entries(E.ITEMS).map(([id, x]) => ({ label: x.n, cost: '×' + it[id], tag: x.d, off: !it[id] || id === 'drink' && S.party.every(q => q.up), go: () => x.w === 'healAll' ? done({ k: 'item', id }) : who(q => id === 'drink' ? !q.up : q.up, { k: 'item', id }) })), { label: 'Back', back: 1, cls: 'back', go: main }]);
    const main = () => menu([{ label: 'Play', tag: 'Tap on the beat', go: () => done({ k: 'play' }) }, ...E.SKILLS[p.id].map((s, k) => ({ label: s.n, cost: s.c, tag: p.muted ? 'Blocked this turn' : s.tag, off: p.mp < s.c || p.muted > 0, go: () => s.w === 'healOne' ? who(q => q.up, { k: 'skill', s: k }) : done({ k: 'skill', s: k }) })), { label: 'Items', tag: 'Green room', off: !Object.values(it).some(Boolean), go: items }, { label: 'Tune up', tag: 'MP and guard', go: () => done({ k: 'tune' }) }]);
    main(); const enc = $('#encore'), b = E.BANDS[run.band]; enc.hidden = S.hype < 100; enc.querySelector('b').textContent = `Encore: ${b.encore}`; enc.onclick = e => { e.stopPropagation(); Snd.fx('pick'); done({ k: 'encore' }); };
    if (auto) setTimeout(() => done(auto(i)), 0);
  });
  let auto = null;

  // ---- blows and boosts
  function hurtBoss(n, big) { bossHp = Math.max(0, bossHp - n); pose(boss, 'hurt', .07); boss.tint = [1, 1, 1, .75]; boss.kick = big ? .34 : .16; shake(big ? .10 : .045); pop(add(chest(boss), [rnd(-.2, .2), .35, .2]), n, big ? 'big' : ''); puff(FX.star, chest(boss), { s: .5, e: big ? 2.6 : 1.5, c: [1, .9, .6], d: .22, r: rnd(0, 1) }); burst(chest(boss), big ? 16 : 7, [[1, .8, .4], [1, .5, .3], [1, 1, .8]]); Snd.fx(big ? 'big' : 'hit'); draw(); const k = ++boss.hk || (boss.hk = 1); later(.42, () => { if (boss.hk === k && boss.k === 'hurt' && !boss.out) pose(boss, 'idle', .25); }); }
  function hurtOne(i, n) { const A = party[i]; disp[i].hp = Math.max(0, disp[i].hp - n); pose(A, 'hurt', .07); A.tint = [1, .25, .2, .6]; A.kick = .18; shake(.05); pop(add(head(A), [0, -.25, 0]), n, 'ow'); burst(chest(A), 6, [1, .5, .35]); Snd.fx('hit'); draw(); const k = A.hk = (A.hk || 0) + 1; later(.45, () => { if (A.hk === k && !disp[i].down) rest(i); }); }
  const glimmer = (A, c) => { for (let i = 0; i < 12; i++) puff(i % 3 ? FX.glow : FX.star, add(A.pos, [rnd(-.45, .45), rnd(.0, .7), rnd(-.3, .45)]), { v: [0, rnd(.7, 1.5), 0], s: rnd(.12, .30), e: .03, c, d: rnd(.5, 1), wait: i * .03 }); };
  async function apply(out, o = {}) {
    let n = 0; for (const e of out) {
      if (e.t === 'hit' && e.on === 'boss') { if (o.each) await o.each(n); hurtBoss(e.n, o.big); n++; }
      else if (e.t === 'hit') { hurtOne(e.on, e.n); if (!o.all) await wait(.1); }
      else if (e.t === 'ko') { const A = party[e.on]; disp[e.on].down = true; disp[e.on].hp = 0; A.hk = (A.hk || 0) + 1; later(.25, () => { pose(A, 'ko', .5); Snd.fx('down'); }); draw(); }
      else if (e.t === 'heal') { const c = [.55, 1, .6]; if (e.on === 'boss') { bossHp += e.n; pop(head(boss), '+' + e.n, 'up'); glimmer(boss, c); } else { disp[e.on].hp += e.n; pop(head(party[e.on]), '+' + e.n, 'up'); glimmer(party[e.on], c); later(.3, () => rest(e.on)); } if (!n++) Snd.fx('heal'); draw(); }
      else if (e.t === 'up') { disp[e.on].down = false; disp[e.on].hp = S.party[e.on].hp; Snd.fx('up'); glimmer(party[e.on], [1, .85, .4]); pop(head(party[e.on]), 'Back up!', 'up'); rest(e.on); draw(); }
      else if (e.t === 'mp') { disp[e.on].mp += e.n; pop(head(party[e.on]), `+${e.n} MP`, 'mp'); glimmer(party[e.on], [.45, .7, 1]); draw(); }
      else if (e.t === 'say') { const A = e.on === 'boss' ? boss : party[e.on]; later(.25, () => pop(add(head(A), [0, .18, 0]), e.s, 'word')); }
    }
  }
  const col = () => hex(E.BANDS[run.band].color), alt = () => hex(E.BANDS[run.band].alt), tip = A => (A.m.at ? A.m.at.tip : chest(A)).slice();
  const toward = (A, B, gap) => { const d = norm(sub([B.home[0], 0, B.home[2]], [A.home[0], 0, A.home[2]])); return add(B.home, mul(d, -gap)); };
  const step = (A, k) => add(A.home, mul(norm(sub([boss.home[0], 0, boss.home[2]], A.home)), k));
  function shoot(A, hit) { // what flies at the boss, by instrument
    const g = Rig.GEAR[A.m.id], a = tip(A), b = chest(boss), c = col(), d = alt(); if (g === 'mic' || g === 'stand') for (let i = 0; i < 3; i++) fly(FX.ring, a, b, .22, { s: .2, e: 1.3, c: i % 2 ? c : d, wait: i * .05 }); else if (g === 'laptop') for (let i = 0; i < 3; i++) beam([rnd(-3, 3), 4.3, -1], b, i % 2 ? c : d, .34, .16); else if (g === 'sticks') { fly(FX.ring, a, b, .2, { s: .3, e: 1.0, c: d }); fly(FX.glow, a, b, .2, { s: .7, e: .9, c }); } else { for (let i = 0; i < 4; i++) fly(i % 2 ? FX.note : FX.note2, add(a, [0, rnd(-.1, .25), 0]), add(b, [0, rnd(-.3, .3), 0]), .22, { s: .34, e: .42, c: i % 2 ? c : d, wait: i * .035, w: rnd(-3, 3) }); fly(FX.slash, a, b, .2, { s: 1.1, e: 1.5, h: .5, c }); } Snd.fx(g === 'mic' || g === 'stand' ? 'wave' : g === 'sticks' ? 'drum' : g === 'laptop' ? 'bolt' : 'whoosh');
  }
  async function playTurn(A, i) {
    shot(() => SHOT.duo(A), .32); pose(A, 'wind', .3); move(A, step(A, .55), .34); Snd.fx('whoosh'); if (!seen.ring) { say('Tap when the rings meet', 1.6); seen.ring = true; }
    const r = auto ? { hit: Math.random() < .6, err: .2 } : await ring.ask(); const b = r.hit; if (b) { Snd.fx('perfect'); pop(add(chest(boss), [0, .75, 0]), 'On beat!', 'gold'); flash('#ffe7a0', .28, .25); } else if (r.err < 9) pop(add(chest(boss), [0, .75, 0]), r.err < 0 ? 'Early' : 'Late', 'word'); hush();
    pose(A, 'hit', .09); await wait(.07); shoot(A); await wait(.2); await apply(E.act(S, i, { k: 'play', beat: b }), { big: b }); await wait(.42); pose(A, 'idle', .25); await move(A, A.home, .26);
  }
  const SKILLFX = {
    async slam(A, go) { shot(() => SHOT.duo(A), .25); pose(A, 'wind', .2); await wait(.22); pose(A, 'cast', .15); Snd.fx('whoosh'); await move(A, toward(A, boss, .95), .55, 2.1); pose(A, 'hit', .07); puff(FX.ring, [boss.pos[0], .2, boss.pos[2]], { s: .4, e: 4, c: col(), d: .45 }); flash('#fff', .45, .3); await apply(go(), { big: true }); shake(.16); await wait(.45); pose(A, 'idle', .25); await move(A, A.home, .4, .5); },
    async hair(A, go) { shot(() => SHOT.duo(A), .25); pose(A, 'wind', .2); await move(A, toward(A, boss, .9), .32, .25); await apply(go(), { big: true, each: async n => { pose(A, 'wind', .1); await wait(.16); pose(A, 'hit', .1); puff(FX.slash, add(chest(boss), [0, .1, .3]), { s: 2, e: 2.9, h: .6, c: n ? alt() : col(), d: .28, r: n ? -.5 : .5 }); Snd.fx('whoosh'); await wait(.09); } }); await wait(.4); pose(A, 'idle', .25); await move(A, A.home, .32, .2); },
    async drum(A, go) { shot(() => SHOT.duo(A), .25); await move(A, step(A, .9), .25); await apply(go(), { each: async n => { pose(A, n % 2 ? 'wind' : 'cast', .07); await wait(.09); pose(A, 'hit', .06); fly(FX.ring, tip(A), chest(boss), .1, { s: .3, e: 1.4, c: n % 2 ? col() : alt() }); Snd.fx('drum', n); await wait(.10); } }); await wait(.4); pose(A, 'idle', .25); await move(A, A.home, .28); },
    async bolt(A, go) { dim(true); shot(SHOT.boss, .3); await wait(.28); for (let k = 0; k < 3; k++) { puff(FX.bolt, [boss.pos[0] + rnd(-.25, .25), 1.9, boss.pos[2] + .1], { s: 1.7, e: 1.9, h: 2.3, c: k % 2 ? alt() : [.9, .95, 1], d: .22, wait: k * .09 }); } Snd.fx('bolt'); flash('#cfe4ff', .5, .35); await wait(.12); await apply(go(), { big: true }); dim(false); await wait(.55); },
    async slash(A, go) { shot(() => SHOT.duo(A), .25); pose(A, 'wind', .2); await wait(.2); pose(A, 'hit', .08); Snd.fx('bolt'); for (let k = 0; k < 3; k++) fly(FX.slash, add(tip(A), [0, k * .2 - .2, 0]), add(chest(boss), [0, k * .25 - .25, 0]), .2, { s: 1.6, e: 2.4, h: .6, c: k % 2 ? alt() : col(), wait: k * .05, r: k * .3 - .3 }); await wait(.2); await apply(go(), { big: true }); await wait(.5); },
    async ring(A, go) { shot(() => SHOT.duo(A), .25); pose(A, 'hit', .1); Snd.fx('wave'); for (let k = 0; k < 6; k++) fly(FX.ring, tip(A), chest(boss), .3, { s: .3, e: 2.6, c: k % 2 ? alt() : col(), wait: k * .05 }); shake(.06); await wait(.32); await apply(go(), { big: true }); await wait(.5); },
    async notes(A, go) { shot(() => SHOT.duo(A), .25); pose(A, 'cast', .15); Snd.fx('buff'); for (let k = 0; k < 16; k++) fly(k % 2 ? FX.note : FX.note2, add(tip(A), [rnd(-.2, .2), rnd(-.1, .6), 0]), add(chest(boss), [rnd(-.3, .3), rnd(-.5, .5), 0]), .42, { s: .3, e: .5, c: [col(), alt(), [1, .4, .8]][k % 3], wait: k * .028, w: rnd(-4, 4) }); await wait(.45); await apply(go(), { big: true }); await wait(.5); },
    async laser(A, go) { dim(true); shot(SHOT.wide, .3); pose(A, 'hit', .15); await wait(.25); Snd.fx('bolt'); for (let k = 0; k < 9; k++) later(k * .045, () => beam([-4.5 + k * 1.1, 4.4, rnd(-1.5, .5)], add(chest(boss), [rnd(-.3, .3), rnd(-.5, .4), 0]), k % 2 ? alt() : col(), .4, .17)); await wait(.3); await apply(go(), { big: true }); dim(false); await wait(.55); },
    async eye(A, go) { dim(true); await wait(.5); shot(SHOT.boss); Snd.fx('debuff'); boss.tint = [.6, .5, 1, .8]; puff(FX.ring, head(boss), { s: 2.5, e: .2, c: alt(), d: .5 }); await apply(go()); await wait(.7); dim(false); },
    async heal(A, go) { shot(() => SHOT.band(.5, .22), .35); await wait(.25); await apply(go()); await wait(.9); },
    async shout(A, go) { shot(() => SHOT.band(.5, .22), .35); Snd.fx('buff'); party.forEach((B, j) => { if (S.party[j].up) for (let k = 0; k < 2; k++) puff(FX.ring, [B.pos[0], .3, B.pos[2]], { v: [0, 1.6, 0], s: 1.1, e: .7, c: k ? alt() : col(), d: .6, wait: k * .15, h: .4 }); }); await wait(.25); await apply(go()); await wait(.85); },
  }; SKILLFX.shield = SKILLFX.shout;
  async function skillTurn(A, i, c) { const s = E.SKILLS[A.pid][c.s]; say(s.n, 1.7); disp[i].mp -= s.c; draw(); shot(() => SHOT.near(A), .28); pose(A, 'cast', .22); Snd.fx('buff'); for (let k = 0; k < 14; k++) { const a = k * .9, p = add(chest(A), [Math.cos(a) * .9, rnd(-.6, .7), Math.sin(a) * .9]); fly(FX.glow, p, tip(A), .45, { s: .22, e: .05, c: k % 2 ? col() : alt(), wait: k * .02 }); } await wait(.62); await SKILLFX[s.fx](A, () => E.act(S, i, c)); pose(A, 'idle', .25); }
  async function encore(i) {
    const b = run.band, n = E.BANDS[b], big = { slgn: [FX.note, FX.note2], jambi: [FX.ring, FX.glow], elite: [FX.wave, FX.ring], beldings: [FX.star, FX.note] }[b], pal = b === 'beldings' ? [[1, .9, .2], [1, .15, .7], [.1, .8, 1]] : [col(), alt(), [1, 1, 1]]; say(n.encore, 2.6, 'Encore'); Snd.fx('cheer'); hypeTo = 1.4; flash(n.color, .5, .5); dim(true); const up = E.alive(S); want = () => SHOT.band(.4, .08);
    let w = 0; if (calm.matches) cut(SHOT.band(.4, .08)); else orbit(s => SHOT.band(.75 - s * .45, .08)); up.forEach(j => pose(party[j], 'cast', .2)); for (let k = 0; k < 5; k++) later(.3 * k, () => { w ^= 1; up.forEach(j => pose(party[j], 'win', .16, w)); Snd.fx('drum', k); up.forEach(j => puff(FX.ring, [party[j].pos[0], .6, party[j].pos[2]], { s: .4, e: 2.2, c: pal[(j + k) % 3], d: .5 })); }); await wait(1.6);
    shot(SHOT.wide, .3); up.forEach(j => pose(party[j], 'hit', .12)); for (let k = 0; k < 44; k++) { const A = party[up[k % up.length]]; fly(big[k % 2], add(chest(A), [0, rnd(-.3, .8), 0]), add(chest(boss), [rnd(-.5, .5), rnd(-.7, .7), 0]), .5, { s: rnd(.3, .6), e: rnd(.6, 1.2), c: pal[k % 3], wait: k * .018, w: rnd(-4, 4) }); } Snd.fx('wave'); later(.3, () => Snd.fx('bolt')); await wait(.75); flash('#fff', .6, .5); puff(FX.ring, chest(boss), { s: .5, e: 6, c: pal[0], d: .6 }); await apply(E.act(S, i, { k: 'encore' }), { big: true }); dim(false); shake(.2); await wait(1); sync();
  }
  async function memberTurn(i, c) {
    const A = party[i]; if (c.k === 'play') await playTurn(A, i); else if (c.k === 'skill') await skillTurn(A, i, c); else if (c.k === 'encore') await encore(i);
    else if (c.k === 'item') { say(E.ITEMS[c.id].n, 1.4); pose(A, 'cast', .2); Snd.fx('whoosh'); if (c.target != null) fly(FX.glow, chest(A), chest(party[c.target]), .3, { s: .5, e: .3, c: [1, .9, .6] }); await wait(.34); await apply(E.act(S, i, c)); await wait(.75); }
    else { say('Tune up', 1.2); pose(A, 'kneel', .25); Snd.fx('buff'); await wait(.25); await apply(E.act(S, i, c)); puff(FX.ring, chest(A), { s: 1.6, e: .9, c: [.5, .75, 1], d: .6 }); await wait(.6); }
    if (!S.over) { sync(); shot(SHOT.wide, .45); await wait(.12); }
  }
  async function bossTurn() {
    const { move: m, out } = E.bossAct(S); if (!m) { boss.tint = [.5, .5, .9, .5]; say(run.band === 'jambi' ? `${S.boss.name} is counting to seven` : `${S.boss.name} misses a turn`, 1.1); pop(head(boss), 'Stunned', 'word'); await wait(.95); sync(); return; }
    const hit = [...new Set(out.filter(e => e.t === 'hit').map(e => e.on))], T = hit.length === 1 ? party[hit[0]] : null; say(m.n, 1.6); shot(SHOT.boss, .25); pose(boss, 'wind', .3); Snd.fx(m.fx === 'shout' || m.n[0] === '“' ? 'yell' : 'whoosh'); await wait(.5);
    if (m.k === 'count') { pose(boss, 'cast', .2); Snd.fx('alarm'); for (let k = 0; k < 3; k++) puff(FX.ring, head(boss), { s: .4, e: 3, c: [1, .4, .2], d: .5, wait: k * .14 }); await wait(.9); }
    else if (m.k === 'heal' || m.k === 'charge') { pose(boss, 'cast', .2); if (m.k === 'charge') { boss.tint = [1, .5, .1, .6]; for (let k = 0; k < 3; k++) puff(FX.ring, chest(boss), { s: 3, e: .3, c: [1, .6, .2], d: .5, wait: k * .12 }); } await apply(out); await wait(.8); }
    else {
      const far = ['bolt', 'beam', 'splash'].includes(m.fx); if (T) { shot(() => fit([...box(T), ...box(boss)], tall ? [-.9, .42, .7] : [-.1, .24, 1], .10), .22); if (!far) await move(boss, toward(boss, T, 1.15), .28, .3); } else { shot(SHOT.wide, .22); await wait(.15); } pose(boss, T ? 'hit' : 'cast', .09); const a = chest(boss), b = T ? chest(T) : null, rings = c => { for (let k = 0; k < 4; k++) puff(FX.ring, a, { s: .5, e: 8, c, d: .7, wait: k * .09 }); };
      if (m.fx === 'splash') { Snd.fx('splash'); for (let k = 0; k < 12; k++) fly(FX.glow, a, add(b, [rnd(-.3, .3), rnd(-.3, .4), 0]), .26, { s: .22, e: .14, c: [1, .75, .3], wait: k * .008 }); await wait(.28); } if (m.fx === 'ring') { Snd.fx('wave'); rings(m.n === 'Sixty Cycle Hum' ? [.4, .7, 1] : [1, .5, .35]); await wait(.35); } if (m.fx === 'slam' || m.fx === 'slash') { Snd.fx('big'); puff(m.fx === 'slash' ? FX.slash : FX.ring, b, { s: .8, e: 2.6, c: [1, .8, .3], d: .3, h: m.fx === 'slash' ? .6 : 1 }); }
      if (m.fx === 'fire') { Snd.fx('fire'); party.forEach(P => { for (let k = 0; k < 12; k++) puff(FX.glow, add(P.pos, [rnd(-.5, .5), 0, rnd(-.3, .4)]), { v: [0, rnd(1, 2.4), 0], s: rnd(.4, .7), e: .05, c: k % 3 ? [1, .42, .08] : [1, .85, .3], d: rnd(.3, .7), wait: k * .03 }); }); await wait(.35); } if (m.fx === 'bolt') { beam(boss.m.at.hR, b, [.5, .75, 1], .35, .18); puff(FX.bolt, add(b, [0, 1, 0]), { s: 1.4, e: 1.6, h: 2.2, c: [.7, .85, 1], d: .3 }); Snd.fx('bolt'); await wait(.1); } if (m.fx === 'beam') { beam(boss.m.at.hR, b, [1, .95, .7], .5, .4); Snd.fx('tick'); await wait(.15); }
      if (m.fx === 'dark') { Snd.fx('dark'); dim(true); await wait(.4); later(.5, () => dim(false)); } if (m.fx === 'flash') { Snd.fx('alarm'); flash('#fff', .75, .6); rings([1, 1, .8]); await wait(.3); }
      await apply(out, { all: true }); await wait(.55);
    } pose(boss, 'idle', .28); if (boss.pos !== boss.home) await move(boss, boss.home, .28); if (!S.over) { sync(); shot(SHOT.wide, .4); await wait(.15); }
  }

  // ---- one set, start to finish
  const seen = {}; const SPOT = { wide: { 5: [[-.95, 1.55], [-2.30, 1.40], [-1.50, .10], [-2.95, .0], [-1.95, -1.30]], 4: [[-1.05, 1.50], [-2.45, 1.05], [-1.40, .0], [-2.60, -.75]], b: [2.05, .10] }, tall: { 5: [[-.85, 1.35], [-1.95, 1.05], [-1.10, .05], [-2.35, -.25], [-1.35, -1.25]], 4: [[-.95, 1.25], [-2.00, .65], [-1.15, -.20], [-2.10, -.95]], b: [1.75, -.45] } };
  function place() { const L = SPOT[tall ? 'tall' : 'wide'], P = L[party.length]; party.forEach((A, i) => { A.home = [P[i][0], 0, P[i][1]]; A.pos = A.home.slice(); }); boss.home = [L.b[0], 0, L.b[1]]; boss.pos = boss.home.slice(); boss.pos = boss.home; }
  const MODEL = (band, id) => band === 'beldings' && id === 'evan' ? 'evan_bass' : id;
  async function load(names, venue, note) { const L = $('#load'); let n = 0; const all = names.length + 1, t = setTimeout(() => { L.hidden = false; }, 250), tickUp = x => { n++; $('#loadBar').style.transform = `scaleX(${n / all})`; return x; }; $('#loadText').textContent = note || 'Loading in'; $('#loadBar').style.transform = 'scaleX(0)'; try { const ms = await Promise.all(names.map(x => GL.model(x).then(tickUp))); const v = await Stage.load(venue).then(tickUp); return { ms, v }; } finally { clearTimeout(t); L.hidden = true; } }
  function screen(name) { mode = name; document.body.dataset.mode = name; document.querySelectorAll('.screen').forEach(s => { s.hidden = s.id !== 'sc-' + name; }); $('#hud').hidden = name !== 'fight'; }
  async function wipe() { if (calm.matches) { $('#black').style.opacity = 1; return; } const c = $('#c'); Snd.fx('swirl'); c.animate([{ transform: 'none', filter: 'none' }, { transform: 'scale(2.6) rotate(38deg)', filter: 'blur(9px) brightness(1.8)' }], { duration: 620, easing: 'ease-in' }); await $('#black').animate([{ opacity: 0 }, { opacity: 0, offset: .45 }, { opacity: 1 }], { duration: 620, fill: 'forwards' }).finished.catch(() => { }); $('#black').getAnimations().forEach(a => a.cancel()); $('#black').style.opacity = 1; }
  const open = () => { const b = $('#black'); b.style.opacity = 0; if (!calm.matches) b.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 450 }); };
  async function playSet() {
    const e = reset(), B = E.BOSSES[run.stage], b = E.BANDS[run.band]; await wipe(); let got; try { got = await load([...b.who.map(([id]) => MODEL(run.band, id)), B.id], B.room, B.place); } catch { return trouble(playSet); } if (e !== epoch) return; run.bag = { ...run.items }; S = E.startFight(run); show = got.v; party = b.who.map(([id], i) => { const A = actor(got.ms[i], [0, 0, 0], 1.05, 1, i); A.pid = id; return A; }); boss = actor(got.ms[b.who.length], [0, 0, 0], -1.05, B.id === 'fuse' ? 1.2 : 1.3, 2); boss.h = ({ heckler: 1.72, freebird: 1.72, fuse: 1.62, curfew: 1.98 })[B.id] * boss.size; actors = [...party, boss]; bossHp = S.boss.hp; screen('fight'); hud(); idleMenu(); $('#cmds').textContent = ''; hush(); relayout(); turn = -1; $('#encore').hidden = true; dim(false); paused = false; run.t0 = clock;
    Snd.play(run.band); open(); const go = SHOT.wide(); want = SHOT.wide; if (calm.matches) cut(go); else { cut({ eye: add(go.eye, [3.4, 1.0, .6]), at: go.at, f: go.f * 1.1 }); glide(go, 1.3); } Snd.fx('cheer'); hype = 1; await wait(1.25); shot(SHOT.boss, .35); pose(boss, 'cast', .25); Snd.fx('yell'); say(B.hello, 2.0, B.name); await wait(2.0); pose(boss, 'idle', .3); shot(SHOT.wide, .5); await wait(.45); if (!seen.menu) { say('Pick a move. Time stops while you choose.', 2.6); seen.menu = true; }
    for (; ;) { const who = await new Promise(ok => { ticking = ok; }); if (who === 'boss') await bossTurn(); else { const c = await choose(who); hush(); await memberTurn(who, c); } if (S.over) break; }
    run.stats.ms += (clock - run.t0) * 1000; S.over === 'win' ? await won(B) : await lost(B);
  }
  async function won(B) {
    boss.out = true; bossHp = 0; draw(); shot(SHOT.boss, .3); pose(boss, 'kneel', .4); say(B.bye, 2.3, B.name); await wait(1.5); Snd.fx('heal'); for (let k = 0; k < 30; k++) puff(k % 2 ? FX.star : FX.glow, add(boss.pos, [rnd(-.5, .5), rnd(.1, 1.8), rnd(-.3, .3)]), { v: [0, rnd(.6, 1.8), 0], s: rnd(.15, .4), e: .03, c: [1, .7, .35], d: rnd(.6, 1.2), wait: k * .025 }); await tween(1.0, t => { boss.gone = t; }); Snd.play('win'); Snd.fx('cheer'); hypeTo = 1.4; S.party.forEach((p, i) => { disp[i].down = false; }); dance(); measureFor('end'); if (calm.matches) shot(() => SHOT.band(.5)); else { want = null; orbit(s => SHOT.band(.9 - Math.min(s, 14) * .11, .13)); } confetti(); await wait(1.5);
    const E1 = epoch; if (run.stage === 3) finish(true); else perks(); void E1;
  }
  function dance() { let w = 0; const e = epoch, f = () => { if (e !== epoch) return; w ^= 1; party.forEach((A, i) => pose(A, 'win', .2, (w + i) % 2)); later(60 / 150 * 1.0 * 1, f); }; f(); }
  function confetti() { const e = epoch, c = [col(), alt(), [1, .85, .4]]; let n = 0; const f = () => { if (e !== epoch || n++ > 26) return; for (let k = 0; k < 4; k++) puff(k % 2 ? FX.star : FX.note, [rnd(-3.8, 1.2), 3.4, rnd(-1.5, 2)], { v: [rnd(-.3, .3), -1, 0], s: .2, e: .14, c: c[k % 3], d: 2, w: rnd(-5, 5), a: .8 }); later(.13, f); }; f(); }
  async function lost(B) { shot(SHOT.boss, .4); pose(boss, 'cast', .3); Snd.fx('down'); await wait(1); Snd.play('lose'); hypeTo = .05; finish(false); void B; }
  const measureFor = () => { $('#hud').hidden = true; inset.l = 0; inset.t = tall ? 0 : H * .03; inset.b = tall ? H * .50 : 0; };

  // ---- between sets, and the end
  function choices(list, host) { host.textContent = ''; list.forEach(([label, tag, go, main]) => { const b = el('button', main ? 'go' : ''); b.type = 'button'; b.append(el('span', 'l', label)); if (tag) b.append(el('small', '', tag)); b.onclick = () => { host.querySelectorAll('button').forEach(x => { x.disabled = true; }); Snd.fx('pick'); go(); }; host.append(b); }); if (keys) host.querySelector('button')?.focus(); }
  const SETS = ['The dive bar', 'The patio', 'The club', 'The theater'];
  function perks() { screen('end'); measureFor(); $('#endKick').textContent = `Set ${run.stage + 1} of 4 done`; $('#endTitle').textContent = 'The crowd wants more'; $('#endText').textContent = `Everyone is rested for ${SETS[run.stage + 1].toLowerCase()}. Pick one thing to take with you.`; $('#stats').hidden = true; choices(E.offerPerks(run).map(id => { const p = E.PERKS.find(x => x.id === id); return [p.n, p.d, () => { E.addPerk(run, id); run.stage++; playSet(); }]; }), $('#endBtns')); }
  const store = { get() { try { return JSON.parse(localStorage.getItem('botb') || '{}'); } catch { return {}; } }, set(v) { try { localStorage.setItem('botb', JSON.stringify(v)); } catch { } } }, mmss = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
  function finish(win) {
    const st = run.stats, all = store.get(), b = all[run.band] || {}, pct = st.tries ? Math.round(st.beats / st.tries * 100) : 0; let best = false; if (win && (!b.ms || st.ms < b.ms)) { best = !!b.ms; b.ms = Math.round(st.ms); } if (win) b.won = true; b.set = Math.max(b.set || 0, win ? 4 : run.stage); all[run.band] = b; store.set(all); screen('end'); measureFor(); $('#endKick').textContent = E.BANDS[run.band].name; $('#endTitle').textContent = win ? 'You won the night' : 'The set got cut short'; $('#endText').textContent = win ? 'Four sets, four rough crowds, and nobody asked for a refund.' : `${E.BOSSES[run.stage].name} got the last word in set ${run.stage + 1}.`;
    const L = $('#stats'); L.hidden = false; L.textContent = ''; for (const [k, v] of [['On the beat', pct + '%'], ['Time', mmss(st.ms)], ['Encores', st.encores], ['Knocked out', st.downs]]) { const d = el('div'); d.append(el('dt', '', k), el('dd', '', v)); L.append(d); } if (best) $('#endText').textContent += ' That’s your fastest win yet.';
    choices(win ? [['Play again', '', () => start(run.band), true], ['Pick another band', '', bands], OUT] : [['Try that set again', 'Same band, same perks', () => { run.items = { ...run.bag }; playSet(); }, true], ['Pick another band', '', bands], OUT], $('#endBtns'));
  }
  const start = band => { run = E.newRun(band); playSet(); };

  // ---- the title and the band picker
  const CAST = ['james', 'evan', 'paul', 'kevin', 'irfan', 'aaron', 'josh', 'kenny', 'matt', 'patrick', 'michael'], ROW = [[0, 1.5], [-1.15, 1.25], [1.15, 1.25], [-2.3, .95], [2.3, .95], [-.6, .25], [.6, .25], [-1.75, .0], [1.75, .0], [-2.95, -.15], [2.95, -.15]];
  async function title() {
    const e = reset(); party = []; boss = null; actors = []; screen('title'); let v; try { v = await load(['james', 'evan', 'paul'], 'theater', 'Setting up'); } catch { return trouble(title); } if (e !== epoch) return; show = v.v; hypeTo = .6; size(); measure(); Snd.play('title'); const t = () => fit([[-2.0, .1, 1], [2.0, .1, 1], [-2.0, 1.75, 1], [2.0, 1.75, 1]], [0, tall ? .10 : .16, 1], tall ? -.06 : .0); want = t; cut(t()); open(); if (!calm.matches) { want = null; orbit(s => { const c = t(), a = Math.sin(s * .16) * .22, d = sub(c.eye, c.at); return { eye: add(c.at, [d[0] * Math.cos(a) + d[2] * Math.sin(a), d[1], d[2] * Math.cos(a)]), at: c.at, f: c.f }; }); }
    for (let i = 0; i < CAST.length; i++) { const m = await GL.model(CAST[i]).catch(() => null); if (e !== epoch) return; if (!m) continue; const p = ROW[i], A = actor(m, [p[0], 0, p[1]], -p[0] * .12, 1, i); A.pid = m.id; actors.push(A); party.push(A); if (i > 2) { puff(FX.ring, [p[0], .5, p[1]], { s: .3, e: 2, c: [1, .8, .4], d: .4 }); } }
    let k = 0; const hop = () => { if (e !== epoch) return; const A = actors[k++ * 7 % actors.length]; if (A) { pose(A, k % 3 ? 'cast' : 'win', .25); later(1.5, () => { if (e === epoch) pose(A, 'idle', .3); }); } later(1.1, hop); }; hop();
  }
  let sel = 'slgn'; async function bands() {
    const e = reset(); screen('bands'); boss = null; turn = -1; dim(false); $('#black').style.opacity = 0; if (!show || show.name !== 'theater') { try { show = (await load([], 'theater')).v; } catch { return trouble(bands); } if (e !== epoch) return; } Snd.play('title'); hypeTo = .7; const L = $('#bandList'), won = store.get(); L.textContent = ''; for (const [id, b] of Object.entries(E.BANDS)) { const x = el('button'); x.type = 'button'; x.dataset.id = id; x.style.setProperty('--b', b.color); x.append(el('span', 'l', b.name)); if (won[id]?.won) x.append(el('span', 'c', `Won ${mmss(won[id].ms)}`)); x.onclick = () => { Snd.fx('tap'); pick(id); }; L.append(x); } $('#bandGo').onclick = () => { Snd.fx('pick'); start(sel); }; size(); measure(); pick(sel);
  }
  async function pick(id) {
    sel = id; const e = reset(), b = E.BANDS[id]; document.querySelectorAll('#bandList button').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.id === id))); $('#bandName').textContent = b.name; $('#bandWho').textContent = b.who.map(([p, r]) => `${E.NAME[p]} ${r.toLowerCase()}`).join(', '); $('#bandEnc').textContent = `Encore: ${b.encore}. ${b.about}`; measure(); let got; try { got = await load(b.who.map(([p]) => MODEL(id, p)), 'theater'); } catch { return trouble(() => pick(id)); } if (e !== epoch) return; run = { band: id, perks: {} }; const n = b.who.length, X = n === 5 ? [0, -.95, .95, -1.75, 1.75] : [-.5, .5, -1.4, 1.4], Z = n === 5 ? [1.5, 1.0, 1.0, .35, .35] : [1.4, 1.4, .7, .7]; party = b.who.map(([p], i) => { const A = actor(got.ms[i], [X[i], 0, Z[i]], -X[i] * .15, 1, i); A.pid = p; return A; }); actors = party.slice(); measure(); want = () => SHOT.band(0, .12); cut(want()); party.forEach((A, i) => { later(i * .07, () => { pose(A, 'win', .2, i % 2); puff(FX.star, head(A), { s: .3, e: 1.2, c: col(), d: .35 }); }); later(1 + i * .05, () => pose(A, 'idle', .35)); });
  }
  function trouble(again) { screen('end'); measureFor(); $('#black').style.opacity = 0; $('#endKick').textContent = ''; $('#endTitle').textContent = 'Something didn’t load'; $('#endText').textContent = 'Check your connection, then try again.'; $('#stats').hidden = true; choices([['Try again', '', again, true], OUT], $('#endBtns')); }

  // ---- the way out. The app opens this page in a frame (components/SecretGame.js) and listens for these.
  const tell = m => { if (parent !== window) parent.postMessage('botb:' + m, location.origin); }, leave = () => { if (parent === window) location.href = '/'; else tell('close'); }, OUT = ['Back to the app', '', leave];

  // ---- buttons and keys
  function sound() { const b = Snd.on; document.querySelectorAll('.snd').forEach(x => { x.setAttribute('aria-pressed', String(b)); x.setAttribute('aria-label', b ? 'Sound on' : 'Sound off'); }); }
  function pause(on) { if (mode !== 'fight') return; paused = on; $('#pause').hidden = !on; Snd.duck(on ? .12 : .55); if (on) { choices([['Keep playing', '', () => pause(false), true], ['Start this set over', '', () => { pause(false); run.items = { ...run.bag }; playSet(); }], ['Pick another band', '', () => { pause(false); bands(); }], OUT], $('#pauseBtns')); } else last = performance.now(); }
  function wire() {
    $('#leave').onclick = () => { Snd.fx('back'); leave(); }; $('#titleGo').onclick = () => { Snd.start(); Snd.fx('pick'); bands(); }; $('#back').onclick = () => { Snd.fx('back'); $('#black').style.opacity = 1; title(); }; $('#menuBtn').onclick = e => { e.stopPropagation(); if (!ring.ok) pause(true); }; document.querySelectorAll('.snd').forEach(b => { b.onclick = e => { e.stopPropagation(); Snd.start(); Snd.set(!Snd.on); sound(); }; }); sound();
    addEventListener('pointerdown', e => { keys = false; Snd.start(); if (ring.ok && !e.target.closest('.snd')) { e.preventDefault(); ring.tap(); } }, { capture: true }); let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (running) relayout(); }, 60); });
    addEventListener('keydown', e => { if (e.repeat) return; if (ring.ok && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); ring.tap(); return; } if (e.key === 'Escape') { if (mode === 'title') leave(); else if (mode === 'fight' && !ring.ok) pause(!paused); return; } const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) { if (e.key === 'Tab') keys = true; return; } keys = true; const host = paused ? $('#pauseBtns') : mode === 'fight' ? $('#panel') : document.querySelector('.screen:not([hidden])'), B = [...host.querySelectorAll('button:not(:disabled)')].filter(b => b.offsetParent); if (!B.length) return; e.preventDefault(); const i = B.indexOf(document.activeElement); B[(i + d + B.length) % B.length].focus(); Snd.fx('tap'); });
    $('#c').addEventListener('webglcontextlost', e => { e.preventDefault(); running = false; document.body.classList.add('dark'); screen('end'); $('#endKick').textContent = ''; $('#endTitle').textContent = 'The picture stopped'; $('#endText').textContent = 'Your phone ran low on memory. Reload to keep playing.'; $('#stats').hidden = true; choices([['Reload', '', () => location.reload(), true], OUT], $('#endBtns')); });
  }
  function boot() {
    dpr = Math.min(devicePixelRatio || 1, 2); wire(); let ok = false; try { ok = typeof DecompressionStream !== 'undefined' && GL.init($('#c')); } catch { ok = false; } if (!ok) { screen('end'); document.body.classList.add('dark'); $('#endTitle').textContent = 'This browser can’t run the game'; $('#endText').textContent = 'It needs 3D graphics. Update your phone or try another browser.'; $('#stats').hidden = true; choices([OUT], $('#endBtns')); tell('ready'); return; }
    size(); running = true; requestAnimationFrame(frame); title(); tell('ready');
  }
  if (/^(localhost|127\.)/.test(location.hostname)) window.T = { get s() { return { mode, S, run, turn, party, boss, cam, parts: parts.length, dpr, slow, clock, inset }; }, set auto(f) { auto = f; if (answer) answer(f(turn)); }, set speed(v) { speed = v; }, start, bands, title, E, SHOT, shot, pose, run(r) { run = r; playSet(); }, ring };
  boot();
})();
