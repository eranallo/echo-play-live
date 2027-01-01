// Small vector and frame helpers. A frame is {x,y,z,o}: three axes and an origin.
"use strict";
var B3 = (() => {
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = len(a); return l > 1e-9 ? mul(a, 1 / l) : [0, 1, 0]; }, mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const R = (m, p) => [m.x[0] * p[0] + m.y[0] * p[1] + m.z[0] * p[2], m.x[1] * p[0] + m.y[1] * p[1] + m.z[1] * p[2], m.x[2] * p[0] + m.y[2] * p[1] + m.z[2] * p[2]];
  const Ri = (m, p) => [dot(m.x, p), dot(m.y, p), dot(m.z, p)], at = (m, p) => add(m.o, R(m, p)), inv = (m, p) => Ri(m, sub(p, m.o));
  const mm = (a, b, o) => ({ x: R(a, b.x), y: R(a, b.y), z: R(a, b.z), o: o || a.o || [0, 0, 0] });
  const rx = a => { const c = Math.cos(a), s = Math.sin(a); return { x: [1, 0, 0], y: [0, c, s], z: [0, -s, c] }; }, ry = a => { const c = Math.cos(a), s = Math.sin(a); return { x: [c, 0, -s], y: [0, 1, 0], z: [s, 0, c] }; }, rz = a => { const c = Math.cos(a), s = Math.sin(a); return { x: [c, s, 0], y: [-s, c, 0], z: [0, 0, 1] }; };
  const rot = v => mm(mm(ry(v[1]), rx(v[0])), rz(v[2]));
  const along = (d, h, o) => { const y = norm(d), x = norm(cross(y, h)); return { x, y, z: cross(x, y), o }; };
  // the smallest turn that takes direction a to direction b
  const turn = (a, b) => { const v = cross(a, b), c = dot(a, b), k = 1 / Math.max(1 + c, .02); const [x, y, z] = v; return { x: [x * x * k + c, x * y * k + z, x * z * k - y], y: [x * y * k - z, y * y * k + c, y * z * k + x], z: [x * z * k + y, y * z * k - x, z * z * k + c] }; };
  const ik = (a, t, l1, l2, pole) => { let d = sub(t, a), L = len(d); const mx = (l1 + l2) * .995; if (L > mx) { t = add(a, mul(d, mx / L)); d = sub(t, a); L = mx; } const u = norm(d), c = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), w = norm(sub(pole, mul(u, dot(pole, u)))); return [add(a, add(mul(u, l1 * c), mul(w, l1 * Math.sqrt(Math.max(0, 1 - c * c))))), t]; };
  // 4x4 column-major, for the camera
  const persp = (fy, asp, n, f) => { const t = 1 / Math.tan(fy / 2); return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; };
  const look = (e, c, up = [0, 1, 0]) => { const z = norm(sub(e, c)), x = norm(cross(up, z)), y = cross(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]; };
  const m4 = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
  return { add, sub, mul, dot, len, cross, norm, mix, clamp, lerp, ss, R, Ri, at, inv, mm, rx, ry, rz, rot, along, turn, ik, persp, look, m4 };
})();
