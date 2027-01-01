// The skeleton: takes a pose, places every bone, and keeps hands on instruments.
"use strict";
var Rig = (() => {
  const { add, sub, mul, dot, len, cross, norm, mix, clamp, lerp, R, Ri, at, inv, mm, rx, ry, rz, rot, along, turn, ik } = B3;
  const GEAR = { james: 'mic', paul: 'v', evan: 'guitar', evan_bass: 'bass', kevin: 'bass', irfan: 'sticks', josh: 'mic', kenny: 'sticks', patrick: 'laptop', aaron: 'stand', matt: 'guitar', michael: 'sticks', heckler: 'free', freebird: 'free', fuse: 'free', curfew: 'free' };
  const TALL = { josh: 1.05, michael: 1.045, paul: 1.03, patrick: 1.02, evan: 1.01, evan_bass: 1.01, matt: 1.01, irfan: .99, kenny: .96 }, OUT = { paul: .014, matt: .014, evan: .005, evan_bass: .005, kevin: .006 }; // how tall each person is, and how far the guitar sits out from them
  const LONG = { evan: .28, evan_bass: .18, freebird: 1, matt: .45 };
  // Final Fantasy IX proportions: big head, hands and feet on a short, sturdy body
  const FF9 = { body: .90, head: 1.52, hand: 1.36, foot: 1.36, arm: .84, leg: .76, limb: 1.08, gear: .92, neck: .050, up: 0 };
  const SIZE = { fuse: { body: 1, head: 1, hand: 1.15, foot: 1.1, arm: 1, leg: 1, limb: 1, gear: 1, neck: .05, up: .07 }, curfew: { ...FF9, head: 1.34, body: 1.0, arm: .92, leg: .84, limb: 1.1 }, heckler: { ...FF9, body: .96, limb: 1.04 }, freebird: { ...FF9 } };
  const isG = g => g === 'guitar' || g === 'v' || g === 'bass';

  // ---- poses, as numbers that can be blended
  const base = () => ({ pel: [0, .895, .01], pr: [0, -.10, 0], cr: [.10, -.06, 0], hr: [-.04, .16, 0], fR: [-.15, .085, -.17], fL: [.13, .085, .20], yR: -.45, yL: .15, tR: 0, tL: 0, yaw: 0, tilt: 0, root: [0, 0, 0], neckUp: .42, neckYaw: .30, gO: [-.05, -.235, .175], wR: [-.27, -.20, .16], wL: [.27, -.20, .18], dR: [.1, -.5, .8], dL: [-.1, -.5, .8], pR: [-.7, -.45, -.6], pL: [.7, -.5, -.5], sR: [0, .3, 1], sL: [0, .3, 1], oR: 0, oL: 0, mouth: 0, eyes: 0, whip: 0, lap: 0, wing: 0 });
  function pose(id, k, t = 0) {
    const g = GEAR[id], G = isG(g), M = g === 'mic' || g === 'stand', D = g === 'sticks', q = base(); if (g === 'free') return bossPose(id, k, t, q);
    if (G) { q.cr = [.10, -.20, 0]; q.hr = [-.04, .34, 0]; }
    if (g === 'mic') { q.wL = [.30, -.17, .16]; q.dL = [.10, -.35, .9]; q.oL = 1; q.pL = [.7, -.4, -.7]; q.pR = [-.8, -.75, -.1]; }
    if (g === 'stand') { q.wL = [.27, -.24, .12]; q.dL = [-.1, -.6, .75]; q.pR = [-.85, -.70, -.1]; }
    if (D) { q.wR = [-.17, -.13, .27]; q.wL = [.17, -.10, .29]; q.dR = [.20, .05, 1]; q.dL = [-.20, .10, 1]; q.sR = [.45, .55, .70]; q.sL = [-.40, .62, .68]; q.pR = [-1, -.55, -.35]; q.pL = [1, -.55, -.35]; }
    if (g === 'laptop') { q.wL = [.16, -.205, .285]; q.dL = [-.25, .02, 1]; q.oL = q.oR = 1; q.wR = [-.08, -.120, .270]; q.dR = [.30, -.18, 1]; q.pR = [-1, -.5, -.4]; q.pL = [1, -.6, -.4]; }
    switch (k) {
      case 'wind': q.pel = [0, .850, -.07]; q.cr = [-.10, G ? -.36 : -.34, 0]; q.hr = [.12, .34, 0]; q.neckUp = .18;
        if (D) { q.wR = [-.16, .36, -.02]; q.wL = [.17, .37, .04]; q.dR = [.1, 1, -.2]; q.dL = [-.1, 1, -.1]; q.sR = [.15, .55, -.8]; q.sL = [-.1, .6, -.75]; q.pR = [-1, .1, -.2]; q.pL = [1, .1, 0]; }
        if (M) { q.wL = [.34, .02, -.16]; q.dL = [.60, .10, .45]; q.oL = 0; q.pL = [.6, -.6, -.8]; } break;
      case 'hit': q.pel = [0, .755, .22]; q.fL = [.13, .085, .52]; q.fR = [-.17, .105, -.40]; q.tR = .42; q.cr = [G ? -.05 : .36, G ? -.16 : .10, 0]; q.hr = [G ? -.06 : -.26, G ? .30 : .06, 0]; q.mouth = 1; q.neckUp = .98; q.gO = [-.045, -.195, .180]; q.whip = 1;
        if (D) { q.wR = [-.10, -.15, .44]; q.wL = [.15, -.06, .45]; q.dR = [.1, -.35, 1]; q.dL = [-.1, -.25, 1]; q.sR = [.50, .12, .88]; q.sL = [-.50, .24, .88]; }
        if (M) { q.wL = [.16, .14, .50]; q.dL = [-.05, .12, 1]; q.oL = 2; q.pL = [.8, -.7, -.1]; }
        if (g === 'laptop') { q.lap = 1; q.wL = [.18, -.01, .43]; q.wR = [-.09, -.01, .41]; q.dL = [-.15, .1, 1]; q.dR = [.15, .1, 1]; } break;
      case 'cast': q.pel[1] = .905; q.cr = [-.18, G ? -.14 : -.04, 0]; q.hr = [-.24, G ? .26 : .10, 0]; q.mouth = 1; q.neckUp = .84; q.gO = [-.045, -.200, .180]; q.whip = .15;
        if (M) { q.wL = [.33, .30, .17]; q.dL = [.25, 1, .25]; q.oL = 1; q.pL = [1, -.5, -.1]; }
        if (D) { q.wR = [-.29, .41, .10]; q.wL = [.29, .41, .11]; q.dR = [.1, 1, .15]; q.dL = [-.1, 1, .15]; q.sR = [.88, .46, .15]; q.sL = [-.88, .46, .1]; q.pR = [-1, -.1, .1]; q.pL = [1, -.1, .1]; }
        if (g === 'laptop') { q.cr = [0, -.04, 0]; q.hr = [.10, .05, 0]; q.mouth = 0; } break;
      case 'hurt': q.pel = [0, .880, -.10]; q.fL = [.13, .16, .24]; q.tL = -.35; q.fR = [-.16, .085, -.24]; q.cr = [-.30, G ? -.20 : -.12, .10]; q.hr = [-.34, .20, -.10]; q.eyes = 1; q.neckUp = .20;
        if (M) { q.wL = [.36, .02, .12]; q.dL = [.5, .3, .5]; q.oL = 1; } if (D) { q.wR = [-.30, -.02, .12]; q.wL = [.32, .04, .14]; q.sR = [-.2, .7, .5]; q.sL = [.2, .8, .4]; } break;
      case 'kneel': q.pel = [0, .500, -.04]; q.fL = [.14, .085, .26]; q.fR = [-.13, .125, -.40]; q.tR = 1.05; q.yR = -.05; q.cr = [.34, G ? -.18 : 0, 0]; q.hr = [.34, .12, 0]; q.eyes = 1; q.neckUp = .30; q.gO = g === 'v' ? [-.03, -.175, .215] : [-.03, -.215, .195];
        if (M) { q.wL = [.14, -.27, .28]; q.dL = [0, -.6, .8]; q.oL = 0; } if (D) { q.wR = [-.15, -.27, .22]; q.wL = [.15, -.25, .27]; q.sR = [.55, .30, .78]; q.sL = [-.55, .36, .78]; } break;
      case 'win': q.pel = [0, .915, 0]; q.cr = [-.10, G ? -.16 : -.04, t ? .05 : -.05]; q.hr = [-.14, G ? .10 : -.10, 0]; q.mouth = 1; q.neckUp = t ? 1.22 : .95; q.gO = [-.05, -.150, .185];
        if (M) { q.wL = [.24, .42 + .03 * t, .06]; q.dL = [.05, 1, .05]; q.oL = t ? 1 : 0; q.pL = [1, 0, -.1]; }
        if (D) { q.wR = [-.27, .40, .07]; q.wL = [.27, .40, .07]; q.dR = [-.1, 1, .1]; q.dL = [.1, 1, .1]; q.sR = [t ? .30 : .80, .75, .25]; q.sL = [t ? -.30 : -.80, .75, .25]; q.pR = [-1, 0, -.1]; q.pL = [1, 0, -.1]; }
        if (g === 'laptop') { q.lap = 1; q.wL = [.18, .05 + .05 * t, .43]; q.wR = [-.09, .05 + .05 * t, .41]; q.dL = [-.15, .1, 1]; q.dR = [.15, .1, 1]; } break;
      case 'ko': q.tilt = -1.5; q.yaw = .62; q.root = [0, .17, 0]; q.pel = [0, .90, 0]; q.pr = [0, .35, 0]; q.fL = [.15, .10, .22]; q.fR = [-.16, .06, .03]; q.yL = .5; q.yR = -.6; q.cr = [.05, .15, 0]; q.hr = [.10, .35, 0]; q.eyes = 1; q.neckUp = .35; q.gO = [-.04, -.20, .19];
        if (M) { q.wL = [.38, -.25, .12]; q.dL = [.25, -.9, .25]; q.oL = 1; q.pL = [.9, -1, .4]; } if (D) { q.pR = [-.9, -.1, .1]; q.pL = [.9, -.1, .1]; q.wR = [-.30, -.12, .24]; q.wL = [.30, 0, .24]; q.dR = [-.5, -.5, .3]; q.dL = [1, .3, .1]; q.sR = [.45, .55, .70]; q.sL = [-.1, .8, .4]; } break;
    }
    return q;
  }
  function bossPose(id, k, t, q) {
    q.pR = [-.9, -.4, -.5]; q.pL = [.9, -.4, -.5]; const lunge = () => { q.pel = [0, .78, .20]; q.fL = [.13, .085, .50]; q.fR = [-.17, .105, -.38]; q.tR = .42; };
    if (k === 'hurt') { q.pel = [0, .880, -.10]; q.fL = [.13, .16, .24]; q.tL = -.35; q.fR = [-.16, .085, -.24]; q.cr = [-.30, -.12, .10]; q.hr = [-.34, .20, -.10]; q.eyes = 1; }
    if (k === 'kneel') { q.pel = [0, .500, -.04]; q.fL = [.14, .085, .26]; q.fR = [-.13, .125, -.40]; q.tR = 1.05; q.yR = -.05; q.cr = [.34, 0, 0]; q.hr = [.34, .12, 0]; q.eyes = 1; }
    if (id === 'heckler') {
      if (k !== 'hurt') { q.mouth = 1; q.hr = [-.06, .10, 0]; } q.wR = [-.05, .22, .30]; q.dR = [.15, .80, .30]; q.oR = 1; q.pR = [-1, -.4, .1]; q.wL = [.36, .30, -.16]; q.dL = [.34, 1, -.22]; q.pL = [1, -.5, -.3];
      if (k === 'wind') { q.cr = [-.16, -.35, 0]; q.wL = [.38, .24, -.26]; q.dL = [.25, 1, -.6]; q.pel = [0, .87, -.08]; }
      if (k === 'hit') { lunge(); q.cr = [.34, .30, 0]; q.hr = [-.28, -.10, 0]; q.wL = [.06, .12, .52]; q.dL = [-.1, .05, 1]; q.wR = [-.34, -.14, -.02]; q.dR = [-.35, -.45, .60]; q.oR = 0; }
      if (k === 'cast') { q.cr = [.12, -.02, 0]; q.hr = [-.16, .05, 0]; q.pel[1] = .86; q.wL = [.34, .36, -.12]; }
      if (k === 'hurt') { q.wR = [-.36, 0, .10]; q.dR = [-.5, .3, .5]; q.wL = [.42, .12, -.10]; q.dL = [.75, .65, -.15]; } if (k === 'kneel') { q.wR = [-.2, -.3, .25]; q.dR = [0, -.5, .8]; q.wL = [.42, .06, -.02]; q.dL = [.85, .50, .0]; q.mouth = 0; }
    }
    if (id === 'freebird') {
      q.wing = .07; if (k !== 'hurt' && k !== 'kneel') { q.cr = [-.10, -.10, 0]; q.hr = [-.16, .10, 0]; q.mouth = 1; } q.wR = [-.24, .42, .18]; q.dR = [-.05, 1, .12]; q.pR = [-1, -.2, .1]; q.wL = [.38, .03, .16]; q.dL = [.55, .25, .7]; q.oL = 1; q.pL = [.8, -.7, -.3];
      if (k === 'wind') { q.pel = [0, .84, -.06]; q.cr = [-.20, -.25, 0]; q.wing = .42; }
      if (k === 'hit') { lunge(); q.cr = [.34, .05, 0]; q.hr = [-.34, 0, 0]; q.wL = [.22, .12, .48]; q.dL = [-.1, .2, 1]; q.wing = -.42; q.whip = 1; }
      if (k === 'cast') { q.wL = [.28, .40, .16]; q.dL = [.05, 1, .1]; q.cr = [-.20, -.05, 0]; q.hr = [-.34, .05, 0]; q.wing = .50; }
      if (k === 'hurt') { q.wing = -.35; q.wR = [-.36, .20, .02]; q.wL = [.40, .12, .02]; q.dR = [-.4, 1, 0]; } if (k === 'kneel') { q.wing = -.75; q.wR = [-.2, -.3, .25]; q.dR = [0, -.5, .8]; q.wL = [.2, -.3, .25]; q.dL = [0, -.5, .8]; q.oL = 0; }
    }
    if (id === 'curfew') {
      if (k !== 'hurt' && k !== 'kneel') { q.fL = [.17, .085, .10]; q.fR = [-.17, .085, -.08]; q.pel = [0, .915, 0]; q.cr = [.02, -.05, 0]; q.hr = [.02, .08, 0]; } q.wR = [-.14, -.02, .36]; q.dR = [.12, .05, 1]; q.pR = [-1, -.5, -.2]; q.wL = [.29, -.245, .11]; q.dL = [-.35, -.75, .35]; q.pL = [1, -.2, -.5];
      if (k === 'wind') { q.cr = [-.10, -.30, 0]; q.wR = [-.30, .26, -.02]; q.dR = [-.05, 1, .1]; q.pel[2] = -.05; }
      if (k === 'hit') { lunge(); q.cr = [.30, .25, 0]; q.hr = [-.1, 0, 0]; q.wR = [-.04, .06, .49]; q.dR = [.02, -.15, 1]; }
      if (k === 'cast') { q.cr = [-.06, -.05, 0]; q.wL = [.24, .34, .20]; q.dL = [0, 1, .15]; q.oL = 1; }
      if (k === 'hurt') { q.wR = [-.34, .02, .12]; q.dR = [-.5, .4, .5]; }
    }
    if (id === 'fuse') {
      q.hr = [0, 0, 0]; q.fL = [.20, .085, .16]; q.fR = [-.22, .085, -.14]; q.wR = [-.52, -.06, .22]; q.wL = [.52, -.02, .22]; q.dR = [.25, .15, 1]; q.dL = [-.25, .15, 1]; q.pR = [-1, -.7, -.3]; q.pL = [1, -.7, -.3]; if (k !== 'hurt' && k !== 'kneel') q.cr = [.05, 0, 0];
      if (k === 'wind') { q.cr = [-.22, 0, 0]; q.wR = [-.44, .44, -.18]; q.wL = [.44, .44, -.18]; q.dR = [-.1, 1, .2]; q.dL = [.1, 1, .2]; }
      if (k === 'hit') { q.pel = [0, .80, .20]; q.fL = [.20, .085, .55]; q.fR = [-.22, .10, -.34]; q.tR = .35; q.cr = [.42, 0, 0]; q.wR = [-.20, .02, .52]; q.wL = [.20, .06, .52]; q.dR = [.15, -.15, 1]; q.dL = [-.15, -.15, 1]; }
      if (k === 'cast') { q.cr = [-.12, 0, 0]; q.wR = [-.50, .46, .10]; q.wL = [.50, .46, .10]; q.dR = [-.3, 1, .15]; q.dL = [.3, 1, .15]; }
      if (k === 'hurt') { q.wR = [-.52, .18, .08]; q.wL = [.52, .18, .08]; q.dR = [-1, .5, .3]; q.dL = [1, .5, .3]; }
    }
    return q;
  }
  const SW = { oR: 1, oL: 1, mouth: 1, eyes: 1 };
  function blend(a, b, t) { const o = {}; for (const k in a) { const x = a[k], y = b[k]; o[k] = SW[k] ? (t < .5 ? x : y) : typeof x === 'number' ? x + (y - x) * t : mix(x, y, t); } return o; }
  // breathing and groove on top of any pose: s is seconds, n offsets people from each other
  function alive(id, q, s, n, amt = 1) { const g = GEAR[id], a = s * 3.1 + n * 1.7, w = Math.sin(a) * amt, b = (1 - Math.cos(a)) * amt, o = { ...q, pel: q.pel.slice(), cr: q.cr.slice(), hr: q.hr.slice(), wR: q.wR.slice(), wL: q.wL.slice() };
    o.pel[1] -= .008 * b; o.pel[0] += .007 * w; o.cr[0] += .024 * b; o.cr[1] += .024 * w; o.hr[0] += -.020 * b + .022 * w; if (g === 'sticks') { o.wR[1] += .030 * w; o.wL[1] -= .030 * w; } else if (g === 'laptop') o.wR[1] += .012 * Math.abs(Math.sin(a * 2.3)); else { o.wL[1] += .014 * w; if (g === 'free') o.wR[1] -= .010 * w; } if (isG(g)) o.neckUp += .022 * w; o.wing += .10 * w; return o; }

  function setup(m) { // measurements taken once from the model's resting pose
    const b = m.bones.map(a => ({ x: a.slice(0, 3), y: a.slice(3, 6), z: a.slice(6, 9), o: a.slice(9) })), S = SIZE[m.id] || FF9, C = b[2], rel = (A, F) => ({ x: Ri(A, F.x), y: Ri(A, F.y), z: Ri(A, F.z), o: inv(A, F.o) });
    m.b = b; m.S = S; m.gear = GEAR[m.id]; m.pal = new Float32Array(23 * 12); m.hair = { d: null, v: [0, 0, 0] }; m.th = [null, null];
    m.mid = mul(inv(b[0], b[1].o), S.body); m.chest = mul(inv(b[1], b[2].o), S.body); m.ua = [rel(C, b[4]), rel(C, b[8])]; m.fa = [rel(b[4], b[5]), rel(b[8], b[9])]; m.hip = [inv(b[0], b[12].o), inv(b[0], b[15].o)];
    const L = (i, j) => len(sub(b[i].o, b[j].o)); m.lu = .285 * S.arm; m.lf = .255 * S.arm; m.lt = L(12, 13) * S.leg; m.ls = L(13, 14) * S.leg; m.tw0 = [0, 1].map(s => { const F = b[5 + s * 4], T = b[6 + s * 4]; return Math.atan2(dot(cross(F.x, T.x), F.y), dot(F.x, T.x)); }); m.LS = (L(12, 13) + L(13, 14)) * S.leg / .84; m.AK = .085 * S.foot;
  }
  function solve(m, q, pos, yaw, dt, size = 1) {
    size *= TALL[m.id] || 1;
    const S = m.S, b = m.b, g = m.gear, H = [1.14 * S.head], hs = H[0], BS = S.body, AS = S.arm * .99, f = new Array(23), floor = (v, t) => q.tilt ? v : [v[0], Math.max(v[1], S.foot * (.085 * Math.cos(t) + (t > 0 ? .150 : .070) * Math.abs(Math.sin(t)))), v[2]], leg = v => [v[0] * 1.02, m.AK + (v[1] - .085) * m.LS, v[2] * m.LS];
    const rt = { ...mm(ry(yaw + q.yaw), rx(q.tilt)), o: q.root }; if (q.tilt) rt.o = add(q.root, mul(ry(yaw).z, .78 * m.LS / .76));
    const pl = leg(q.pel); pl[1] += S.up; f[0] = { ...mm(rt, rot(q.pr)), o: at(rt, pl) }; f[1] = { ...mm(f[0], rot(mul(q.cr, .5))), o: at(f[0], m.mid) }; const C = f[2] = { ...mm(f[0], rot(q.cr)), o: at(f[1], m.chest) };
    const nb = at(C, [0, .196 * BS, -.022 * BS]), hR = mm(C, rot(q.hr)), half = mm(C, rot(mul(q.hr, .5))), Hd = f[3] = { ...hR, o: add(nb, add(R(half, [0, S.neck, .012]), R(hR, [0, .088 * hs, .012]))) };
    const HP = (x, y, z) => at(Hd, [x * hs, y * hs, z * hs]), mouth = HP(0, -.058, .100), sh = [at(C, mul(m.ua[0].o, BS)), at(C, mul(m.ua[1].o, BS))], CV = v => R(C, v);
    let w = [at(C, mul(q.wR, AS)), at(C, mul(q.wL, AS))], d = [norm(CV(q.dR)), norm(CV(q.dL))], ax = [C.x, C.x], to = [mul(C.y, -1), mul(C.y, -1)]; const h = S.hand; let pr = [null, null], ps = [S.gear, S.gear];
    if (g === 'guitar' || g === 'v' || g === 'bass') {
      const u = CV(R(ry(-q.neckYaw), [Math.cos(q.neckUp), Math.sin(q.neckUp), 0])), n = CV(norm([-.16, .10, 1])), x = norm(u), z = norm(sub(n, mul(x, dot(n, x)))), G = { x, y: cross(z, x), z, o: at(C, add(mul(q.gO, BS * 1.02), [0, 0, OUT[m.id] || 0])) }, k = S.gear, fr = (g === 'bass' ? .50 : .43) - .03;
      w[1] = at(G, [fr * k, .030 - .100 * h, .004 - .021 * h]); d[1] = norm(R(G, [.10, 1, .10])); ax[1] = G.x; to[1] = G.z; d[0] = norm(R(G, [.72, -.66, -.16])); w[0] = at(G, [-.068, .088, .070]); ax[0] = R(G, [.66, .72, 0]); to[0] = mul(G.z, -1); pr[0] = pr[1] = G;
    } else if (g === 'mic' || g === 'stand') {
      const st = g === 'stand', md = norm(R(Hd, st ? [-.1, -.30, .95] : [-.42, -.34, .84])), gc = add(mouth, mul(md, .150)); d[0] = norm(R(Hd, st ? [.35, .75, .45] : [.62, .50, .45])); to[0] = norm(R(Hd, st ? [.55, -.1, -.6] : [.3, .2, -.9])); ax[0] = md; w[0] = sub(sub(gc, mul(d[0], .066 * h)), mul(to[0], .024 * h));
      pr[0] = along(md, Hd.y, add(mouth, mul(md, .034))); ps[0] = 1.22;
      if (st) { const tp = add(pr[0].o, mul(md, .15)); let ba = q.tilt ? at(rt, [.35, .25, .30]) : at(rt, [-.16, 0, .50]); if (!q.tilt) ba[1] = .02; pr[1] = along(sub(tp, ba), [0, 0, 1], ba); ps[1] = [1.1, len(sub(tp, ba)) / m.pole, 1.1]; }
    } else if (g === 'sticks') { ax = [norm(CV(q.sR)), norm(CV(q.sL))]; to = [CV([.9, -.5, .5]), CV([-.9, -.5, .5])]; }
    else if (g === 'laptop') { const o = q.lap, L = { ...mm(C, mm(ry(lerp(-.25, -.20, o)), rx(lerp(.10, -.25, o)))), o: at(C, mul(mix([.02, -.165, .40], [.06, .02 + (q.wL[1] + .01), .50], o), AS)) }; pr[0] = L; pr[1] = { ...mm(L, rx(lerp(.30, 1.15, o))), o: at(L, [0, .004, .115]) }; ps = [1, 1]; w = [at(L, [-.13, .020, -.16]), at(L, [.09, -.040, -.17])]; d = [norm(R(L, [.15, -.05, 1])), norm(R(L, [-.05, .06, 1]))]; to = [mul(L.y, -1), L.y]; ax = [L.x, L.x]; }
    if (m.id === 'heckler') { const h1 = norm(add(mul(C.x, .80), mul(C.z, .60))); ax[1] = cross(d[1], h1); to[1] = h1; }
    const pole = [q.pR, q.pL], hand = [], op = [q.oR, q.oL];
    for (let s = 0; s < 2; s++) {
      if (pr[0] && (g === 'guitar' || g === 'v' || g === 'bass')) for (let it = 0; it < 3; it++) { const [e0, w0] = ik(sh[s], w[s].slice(), m.lu, m.lf, CV(pole[s])), fd = norm(sub(w0, e0)), nrm = s ? pr[0].x : pr[0].z, c0 = s ? add(add(w[1], mul(d[1], .072 * h)), mul(norm(sub(to[1], mul(d[1], dot(to[1], d[1])))), .026 * h)) : add(w[0], mul(d[0], .115 * h));
        const flat = norm(sub(fd, mul(nrm, dot(fd, nrm)))), nd = norm(mix(d[s], flat, s ? .30 : .26)); if (s) { const c = dot(d[1], nd), cr = cross(d[1], nd); to[1] = add(add(mul(to[1], c), cross(cr, to[1])), mul(cr, dot(cr, to[1]) / (1 + c))); d[1] = nd; w[1] = sub(sub(c0, mul(nd, .072 * h)), mul(norm(sub(to[1], mul(nd, dot(to[1], nd)))), .026 * h)); } else { d[0] = nd; w[0] = sub(c0, mul(nd, .115 * h)); } }
      const [el, wr] = ik(sh[s], w[s], m.lu, m.lf, CV(pole[s])), ud = norm(sub(el, sh[s])), fd = norm(sub(wr, el)), M0 = m.ua[s], F0 = m.fa[s];
      const U = { ...mm(C, mm(turn(M0.y, Ri(C, ud)), M0)), o: sh[s] }, FA = { ...mm(U, mm(turn(F0.y, Ri(U, fd)), F0)), o: el };
      const y = d[s], x0 = norm(sub(ax[s], mul(y, dot(ax[s], y)))); let z = cross(x0, y), x = x0; if (dot(z, to[s]) < 0) { x = mul(x, -1); z = mul(z, -1); } const Hn = { x, y, z, o: wr }; hand[s] = Hn;
      const tx = norm(sub(x, mul(fd, dot(x, fd)))); const i = 4 + s * 4; f[i] = U;
      { // share the forearm's twist between the elbow and the wrist, so neither end pinches
        let th = Math.atan2(dot(cross(FA.x, tx), fd), dot(FA.x, tx)) - m.tw0[s]; const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), was = m.th[s]; th = dt > 0 && was !== null ? was + wrap(th - was) : wrap(th); if (Math.abs(th) > 4.2) th = wrap(th); m.th[s] = th; th *= .5; const c = Math.cos(th), sn = Math.sin(th), fx = FA.x, fz = FA.z, px = cross(fd, fx), pz = cross(fd, fz); FA.x = add(add(mul(fx, c), mul(px, sn)), mul(fd, dot(fd, fx) * (1 - c))); FA.z = add(add(mul(fz, c), mul(pz, sn)), mul(fd, dot(fd, fz) * (1 - c))); }
      f[i + 1] = FA; f[i + 2] = { x: tx, y: fd, z: cross(tx, fd), o: el }; f[i + 3] = Hn;
      if (g === 'sticks') { const gc = add(at(Hn, [0, .072 * h, 0]), mul(norm(sub(to[s], mul(y, dot(to[s], y)))), .026 * h)); pr[s] = along(ax[s], y, gc); ps = [1.05, 1.05]; }
      const sg = s ? 1 : -1; const hip = at(f[0], [m.hip[s][0] * (m.id === 'fuse' ? 1 : .92), m.hip[s][1] * BS, 0]), yw = s ? q.yL : q.yR, tp = s ? q.tL : q.tR, ft = floor(leg(s ? q.fL : q.fR), tp), fw = R(mm(rt, ry(yw)), [0, 0, 1]), kl = add(fw, R(rt, [sg * .12, 0, 0])), [kn, an] = ik(hip, at(rt, ft), m.lt, m.ls, kl), j = 12 + s * 3;
      f[j] = along(sub(kn, hip), fw, hip); f[j + 1] = along(sub(an, kn), fw, kn); f[j + 2] = { ...mm(mm(rt, ry(yw)), rx(tp)), o: an };
    }
    // long hair: a loose spring that hangs, trails and whips
    { const p = HP(0, -.01, -.045), hm = LONG[m.id] || 0; if (!hm) f[18] = { ...Hd, o: p }; else { const rest = norm(add(add([0, -.45, 0], mul(C.y, -1)), mul(C.z, -.06))), fly = norm(add(mul(Hd.z, -1.25), [0, .22, 0])), want = norm(mix(rest, fly, clamp(q.whip) * hm)), hh = m.hair; if (!hh.d || dt <= 0) { hh.d = want; hh.v = [0, 0, 0]; } else { const st = Math.min(dt, .034); hh.v = mul(add(hh.v, mul(sub(want, hh.d), 150 * st)), Math.exp(-7.5 * st)); hh.d = norm(add(hh.d, mul(hh.v, st))); } const y = mul(hh.d, -1), xr = mix(Hd.x, C.x, .6), x = norm(sub(xr, mul(y, dot(xr, y)))); f[18] = { x, y, z: cross(x, y), o: p }; } }
    f[19] = pr[0] || C; f[20] = pr[1] || C; for (let s = 0; s < 2; s++) { const sg = s ? 1 : -1; f[21 + s] = { ...mm(C, mm(ry(sg * -.16), rz(sg * q.wing))), o: at(C, [sg * .065, .105, -.125]) }; }
    const bs = [BS, BS, BS], li = S.limb, ua = [li, S.arm, li], lg = [li * .98, S.leg, li * .98], hd = [S.head, S.head, S.head], hn = [S.hand, S.hand, S.hand], ft = [S.foot, S.foot, S.foot], g0 = typeof ps[0] === 'number' ? [ps[0], ps[0], ps[0]] : ps[0], g1 = typeof ps[1] === 'number' ? [ps[1], ps[1], ps[1]] : ps[1], sc = [bs, bs, bs, hd, ua, ua, ua, hn, ua, ua, ua, hn, lg, lg, ft, lg, lg, ft, hd, g0, g1, [.95, .95, .95], [.95, .95, .95]], P = m.pal;
    for (let i = 0; i < 23; i++) { const A = f[i], B = b[i], s = sc[i], c = []; for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) c[r * 3 + k] = (A.x[r] * s[0] * B.x[k] + A.y[r] * s[1] * B.y[k] + A.z[r] * s[2] * B.z[k]) * size; const o = [0, 1, 2].map(r => A.o[r] * size + pos[r] - (c[r * 3] * B.o[0] + c[r * 3 + 1] * B.o[1] + c[r * 3 + 2] * B.o[2])); for (let r = 0; r < 3; r++) { P[i * 12 + r * 4] = c[r * 3]; P[i * 12 + r * 4 + 1] = c[r * 3 + 1]; P[i * 12 + r * 4 + 2] = c[r * 3 + 2]; P[i * 12 + r * 4 + 3] = o[r]; } }
    const W = v => [v[0] * size + pos[0], v[1] * size + pos[1], v[2] * size + pos[2]]; m.at = { head: W(Hd.o), chest: W(C.o), pel: W(f[0].o), mouth: W(mouth), hR: W(at(hand[0], [0, .07, .03])), hL: W(at(hand[1], [0, .07, .03])), tip: W(g === 'sticks' ? add(pr[0].o, mul(pr[0].y, .32)) : pr[0] && g !== 'mic' && g !== 'stand' ? at(pr[0], [.05, 0, .05]) : mouth) };
    const one = g !== 'free', mic = g === 'mic' || g === 'stand'; m.show = v => v === 0 || v === 10 && !q.mouth || v === 11 && !!q.mouth || v === 12 && !q.eyes || v === 13 && !!q.eyes || v >= 30 && v < 33 && op[0] === v - 30 || v >= 40 && op[1] === v - 40; void one; void mic;
  }
  return { GEAR, pose, blend, alive, setup, solve };
})();
