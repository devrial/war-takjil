// Cars are one curved shell: cross sections along the length, then glass, lamps and panel gaps laid on that surface.
import * as THREE from 'three';
import { LITE, clamp, lerp } from './gfx.js';

const PI = Math.PI, TOP = 9, FULL = 18, WR = .315;
// roof and belt are [z, height]; z grows towards the nose
const TYPES = {
  mpv: {
    L: 2.14, W: .86, roofW: .63, axle: [-1.3, 1.36], sill: .23,
    roof: [[-2.14, .74], [-2.1, 1.02], [-2.0, 1.3], [-1.86, 1.56], [-1.68, 1.665], [-1.2, 1.725], [-.4, 1.75], [.2, 1.715], [.5, 1.63], [1.16, 1.12], [1.26, 1.07], [1.65, 1.0], [1.95, .89], [2.08, .78], [2.14, .68]],
    belt: [[-2.14, .7], [-2.0, .98], [-1.6, 1.03], [0, 1.0], [1.1, .97], [1.6, .9], [1.95, .8], [2.14, .62]],
    side: [[[-1.78, -1.66], [-1.09, -1.09]], [[-.98, -.98], [-.12, -.12]], [[-.01, -.01], [.98, .5]]], shield: [.53, 1.13], back: [-2.045, -1.84], doors: [-1.02, -.065, .93],
  },
  hatch: {
    L: 1.92, W: .83, roofW: .6, axle: [-1.2, 1.2], sill: .21,
    roof: [[-1.92, .7], [-1.88, .98], [-1.72, 1.2], [-1.46, 1.42], [-1.15, 1.5], [-.5, 1.54], [.05, 1.5], [.35, 1.4], [1.0, 1.03], [1.1, .99], [1.5, .91], [1.75, .81], [1.87, .72], [1.92, .64]],
    belt: [[-1.92, .67], [-1.75, .95], [-1.2, .98], [0, .94], [.95, .9], [1.45, .83], [1.75, .74], [1.92, .58]],
    side: [[[-1.45, -1.2], [-.95, -.95]], [[-.86, -.86], [-.12, -.12]], [[-.01, -.01], [.82, .36]]], shield: [.38, .97], back: [-1.73, -1.42], doors: [-.9, -.065, .78],
  },
  angkot: {
    L: 2.08, W: .83, roofW: .7, axle: [-1.25, 1.12], sill: .24,
    roof: [[-2.08, .8], [-2.06, 1.1], [-2.0, 1.58], [-1.9, 1.8], [-1.7, 1.88], [-1, 1.93], [.4, 1.93], [.85, 1.88], [1.08, 1.76], [1.6, 1.16], [1.7, 1.08], [1.9, .97], [2.02, .84], [2.08, .72]],
    belt: [[-2.08, .76], [-1.98, 1.06], [-1.5, 1.09], [1, 1.07], [1.6, 1.02], [1.9, .88], [2.08, .66]],
    side: [[[-1.86, -1.8], [-1.05, -1.05]], [[-.95, -.95], [-.02, -.02]], [[.5, .5], [1.42, 1.1]]], shield: [1.1, 1.57], back: [-2.03, -1.92], doors: [.44, 1.36], van: 1,
  },
};
// smooth curve through control points, without overshoot
const curve = (P, z) => {
  if (z <= P[0][0]) return P[0][1]; const n = P.length; if (z >= P[n - 1][0]) return P[n - 1][1]; let i = 0; while (P[i + 1][0] < z) i++;
  const d = j => (P[j + 1][1] - P[j][1]) / (P[j + 1][0] - P[j][0]), m = j => { if (j === 0 || j === n - 1) return d(j ? n - 2 : 0); const a = d(j - 1), b = d(j); return a * b <= 0 ? 0 : 2 * a * b / (a + b); };
  const h = P[i + 1][0] - P[i][0], t = (z - P[i][0]) / h, t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * P[i][1] + (t3 - 2 * t2 + t) * h * m(i) + (3 * t2 - 2 * t3) * P[i + 1][1] + (t3 - t2) * h * m(i + 1);
};
function section(T, z) {
  const d = T.L - Math.abs(z), e = clamp(d / .42), W = T.W * (.8 + .2 * Math.sqrt(1 - (1 - e) ** 2)), yt = curve(T.roof, z), yb = Math.min(curve(T.belt, z), yt - .03), cab = clamp((yt - yb) / .5);
  let y0 = T.sill + .05 * (1 - e); for (const a of T.axle) { const q = .385 ** 2 - (z - a) ** 2; if (q > 0) y0 = Math.max(y0, WR + Math.sqrt(q)); }
  const wt = lerp(W - .13, Math.min(T.roofW, W - .1), cab), yr = lerp(yb + (yt - yb) * .55, yt - .09, cab), y1 = Math.max(.42, y0 + .025), y2 = Math.max(.66, y0 + .06), y3 = Math.max(yb - .07, y2 + .01), yy = Math.max(yb, y3 + .02);
  return [[W - .045, y0], [W - .008, Math.min(y1, y3)], [W, Math.min(y2, y3)], [W - .012, y3], [W - .045, yy], [lerp(W - .05, wt, .46) + .012 * cab, lerp(yy, yr, .5)], [wt, Math.max(yr, yy)], [wt - .055, Math.max(yt - .022, yy)], [wt * .55, yt + .012], [0, yt + .022]];
}
// c runs over the car: 0 is the sill on the left, 9 the middle of the roof, 18 the sill on the right
function point(T, z, c) { const s = c > TOP ? FULL - c : c, S = section(T, z), i = Math.min(TOP - 1, Math.floor(s)), f = s - i; return new THREE.Vector3((c > TOP ? -1 : 1) * lerp(S[i][0], S[i + 1][0], f), lerp(S[i][1], S[i + 1][1], f), z); }
const normal = (T, z, c) => { const a = clamp(z - .012, -T.L, T.L), b = clamp(z + .012, -T.L, T.L), n = point(T, b, c).sub(point(T, a, c)).cross(point(T, z, Math.min(FULL, c + .08)).sub(point(T, z, Math.max(0, c - .08)))); return n.normalize().negate(); };
const make = (pos, idx, nor) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); nor ? g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)) : g.computeVertexNormals(); return g; };

function shell(T, lo) {
  const zs = new Set([-T.L, T.L, ...T.roof.map(p => p[0])]); if (!lo) { for (const a of T.axle) for (const q of LITE ? [-1, -.75, 0, .75, 1] : [-1.02, -.99, -.9, -.7, -.38, 0, .38, .7, .9, .99, 1.02]) zs.add(a + q * .385); for (const d of LITE ? [.1] : [.03, .1, .2, .32]) zs.add(T.L - d), zs.add(d - T.L); }
  let Z = [...zs].filter(z => Math.abs(z) <= T.L).sort((a, b) => a - b).filter((z, i, a) => !i || z - a[i - 1] > .012); if (lo) Z = Z.filter((_, i) => i % 2 === 0 || i === Z.length - 1);
  const C = lo ? [0, 2, 4, 6.4, 9, 11.6, 14, 16, 18] : LITE ? [0, 2, 4, 6, 7, 9, 11, 12, 14, 16, 18] : Array.from({ length: 19 }, (_, i) => i), n = C.length, pos = [], idx = [];
  for (const z of Z) for (const c of C) pos.push(...point(T, z, c)); for (let i = 0; i < Z.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + n; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  for (const [z, f] of [[-T.L, 0], [T.L, 1]]) { const b = pos.length / 3; pos.push(0, .5, z); for (const c of C) pos.push(...point(T, z, c)); for (let j = 1; j < n; j++) f ? idx.push(b, b + j, b + j + 1) : idx.push(b, b + j + 1, b + j); idx.push(...(f ? [b, b + n, b + 1] : [b, b + 1, b + n])); }
  return make(pos, idx);
}
// a panel laid on the shell; z0 and z1 may differ between its two c edges, and the corners are clipped
function panel(T, z0, z1, c0, c1, off, nz = 4, nc = 4, cut = .4) {
  if (LITE) { nz = Math.min(nz, 5); nc = Math.min(nc, 4); if (nz > 1 && nc > 1 && nc < 4) nz = nc = 2; cut *= .4; off *= 2.2; }
  const [a0, a1] = [z0].flat().length > 1 ? z0 : [z0, z0].flat(), [b0, b1] = [z1].flat().length > 1 ? z1 : [z1, z1].flat(), pos = [], nor = [], idx = [];
  for (let i = 0; i <= nz; i++) for (let j = 0; j <= nc; j++) {
    let u = i / nz, v = j / nc; if (cut && (i === 0 || i === nz) && (j === 0 || j === nc)) { u += (u ? -1 : 1) * cut / nz; v += (v ? -1 : 1) * cut / nc; }
    const z = lerp(lerp(a0, a1, v), lerp(b0, b1, v), u), c = lerp(c0, c1, v), N = normal(T, z, c), p = point(T, z, c).addScaledVector(N, off); pos.push(p.x, p.y, p.z); nor.push(N.x, N.y, N.z);
  }
  for (let i = 0; i < nz; i++) for (let j = 0; j < nc; j++) { const a = i * (nc + 1) + j, b = a + nc + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  return make(pos, idx, nor);
}
const TYRE = [[.2, -.1], [.285, -.1], [.308, -.082], [WR, -.05], [WR, .05], [.308, .082], [.285, .1], [.2, .1]];
const cache = {}, once = (id, f) => cache[id] ??= f();
function wheel(k, x, z, lo) {
  const s = Math.sign(x); if (lo) { k.cyl('plain', WR, WR, .2, x, WR - .1, z, 0x121315, { rz: PI / 2 }); return; }
  k.geo('plain', once('tyre', () => new THREE.LatheGeometry((LITE ? [TYRE[0], TYRE[2], TYRE[5], TYRE[7]] : TYRE).map(p => new THREE.Vector2(...p)), LITE ? 10 : 22)), 0x17181a, x, WR, z, { rz: PI / 2, sh: 1 }); k.geo('plain', once('dish', () => new THREE.CircleGeometry(.215, LITE ? 10 : 18)), 0x0d0e10, x + s * .045, WR, z, { ry: s * PI / 2, sh: 1 });
  k.geo('chrome', once('rim', () => new THREE.TorusGeometry(.2, .014, 3, LITE ? 8 : 20)), 0xc4c8ca, x + s * .085, WR, z, { ry: PI / 2, sh: 1 });
  for (let i = 0; i < 5; i++) { const a = i / 5 * PI * 2 + z; k.geo('chrome', once('spoke', () => LITE ? new THREE.PlaneGeometry(.058, .17).rotateY(PI / 2) : new THREE.BoxGeometry(.02, .17, .058)), 0xb4b9bc, x + s * .072, WR + Math.cos(a) * .115, z + Math.sin(a) * .115, { rx: a, ry: LITE && s < 0 ? PI : 0, sh: 1 }); } if (!LITE) k.geo('chrome', once('hub', () => new THREE.SphereGeometry(.05, 8, 5)), 0xaab0b3, x + s * .07, WR, z, { s: [.5, 1, 1], sh: 1 });
}
export function vehicle(k, type, x, z, ry, color, lo, sign) {
  const T = TYPES[type], id = type + (lo ? 'l' : ''), P = (mat, col, ...a) => k.geo(mat, once(id + a.join('_'), () => panel(T, ...a)), col, 0, 0, 0, { sh: 1 }), n = lo ? 1 : LITE ? 2 : 5, cut = lo ? 0 : .22, BLACK = 0x0e0f11, GLASS = 0x2a3338, L = T.L;
  k.at(x, 0, z, ry, () => {
    k.geo('gloss', once(id, () => shell(T, lo)), color, 0, 0, 0, { sh: 1 }); k.box('plain', T.W * 1.5, .5, L * 1.72, 0, .2, 0, 0x08090a, { sh: 1 });
    for (const a of T.axle) for (const s of [-1, 1]) wheel(k, s * (T.W - .115), a, lo);
    // glass, each pane on a slightly larger black rubber edge
    const [w0, w1] = T.shield, [b0, b1] = T.back; if (!lo) { P('plain', BLACK, w0 - .035, w1 + .03, 6.25, 11.75, .004, 4, 8, .2); P('plain', BLACK, b0 - .02, b1 + .025, 6.35, 11.65, .004, 3, 8, .2); }
    P('glass', GLASS, w0, w1, 6.55, 11.45, .009, n, lo ? 2 : 8, cut); P('glass', GLASS, b0, b1, 6.65, 11.35, .009, lo ? 1 : 3, lo ? 2 : 8, cut);
    T.side.forEach(([a, b], i) => { for (const m of [0, 1]) { if (T.van && i === 1 && !m) continue; const f = c => m ? FULL - c : c, g = (d, lo2, hi) => m ? [[a[1] - d, a[0] - d], [b[1] + d, b[0] + d], f(hi), f(lo2)] : [[a[0] - d, a[1] - d], [b[0] + d, b[1] + d], lo2, hi]; if (!lo) P('plain', BLACK, ...g(.028, 4.05, 6.05), .004, n, 3, .2); P('glass', GLASS, ...g(0, 4.2, 5.9), .009, n, lo ? 1 : 3, cut); } });
    // lamps wrap around the corners
    for (const m of [0, 1]) {
      const c = (a, b) => m ? [FULL - b, FULL - a] : [a, b], s = m ? -1 : 1, zf = L - .005, zb = .005 - L;
      P('glow', 0xfff0cf, L - .19, zf, ...c(2.35, 3.7), .012, lo ? 1 : 3, lo ? 1 : 2, cut); k.box('glow', .25, .085, .02, s * (T.W * .8 - .17), T.van ? .6 : .545, L, 0xfff0cf, { sh: 1 });
      P('glow', 0x9c0f08, zb, .16 - L, ...c(T.van ? 1.6 : 2.2, T.van ? 3.4 : 4.4), .012, lo ? 1 : 3, lo ? 1 : 2, cut); if (lo) continue;
      P('plain', BLACK, L - .23, zf, ...c(2.1, 3.95), .006, 3, 2, .4); P('glow', 0xc4620a, L - .27, L - .235, ...c(2.6, 3.4), .01, 1, 1, 0);
      P('plain', 0x1a1b1d, T.axle[0] + .4, T.axle[1] - .4, ...c(.02, .8), .006, 4, 1, 0);
      const mz = T.shield[1] - (T.van ? .2 : .3), q = point(T, mz, 4.3); k.geo('gloss', once('mirror', () => new THREE.SphereGeometry(1, LITE ? 6 : 12, LITE ? 4 : 8)), T.van ? BLACK : color, s * (q.x + .1), q.y + .07, mz, { s: [.105, .075, .055], sh: 1 }); k.box('plain', .08, .03, .04, s * (q.x + .02), q.y + .01, mz, BLACK);
      for (const d of T.doors) P('plain', 0x0a0a0b, d - .006, d + .006, ...c(.9, 4.02), .003, 1, 4, 0); for (const d of T.doors.slice(0, -1)) { const h = point(T, d + (T.van ? .1 : .13), 3.1); k.box('chrome', .025, .028, .15, s * (h.x + .012), h.y - .01, h.z, 0xb9bdbf); }
      if (T.van) P('plain', 0xf2efe6, -L + .24, L - .45, ...c(2.25, 2.75), .007, LITE ? 10 : 20, 1, 0);
    }
    if (T.van && !lo) { P('plain', 0x0c0d0f, -.93, .02, .5, 6.1, .016, 6, 12, .3); k.box('chrome', .03, .5, .03, T.W - .06, .95, .02, 0xb9bdbf); k.box('plain', .1, .05, .9, T.W - .08, .3, -.45, 0x2a2b2d); } // the side door of an angkot stays open
    // nose and tail
    const y = T.van ? .6 : .56; k.box('plain', T.W * 1.0, .16, .03, 0, .32, L - .004, BLACK, { sh: 1 }); if (!lo) { k.box('plain', T.W * .8, .1, .03, 0, y, L, BLACK, { sh: 1 }); k.box('chrome', T.W * .74, .016, .04, 0, y + .1, L, 0xc4c8ca, { sh: 1 }); k.box('chrome', T.W * .7, .012, .04, 0, y + .045, L, 0x8d9294, { sh: 1 }); }
    for (const e of [1, -1]) { k.box('plain', .46, .13, .03, 0, e > 0 ? .4 : .47, e * (L + .006), 0xf4f1ea, { sh: 1 }); if (!lo) k.box('plain', .36, .045, .034, 0, e > 0 ? .445 : .515, e * (L + .006), 0x17181a, { sh: 1 }); } k.box('plain', T.W * 1.05, .1, .03, 0, .3, -L + .004, BLACK, { sh: 1 });
    if (sign !== undefined && !lo) k.sign(sign, .95, .2, 0, 1.98, .72, 0);
  });
}

/* ---------- motorcycle and truck ---------- */
// A closed body along the YZ plane. Each ring is [z, y, width, height]; e squares off the cross section, upright keeps every ring vertical.
function hull(rings, n, e = 2.4, upright = false) {
  const pos = [], idx = [], m = rings.length;
  rings.forEach(([z, y, w, h], i) => { const a = rings[Math.max(0, i - 1)], b = rings[Math.min(m - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ty = upright ? 0 : (b[1] - a[1]) / l, tz = upright ? 1 : (b[0] - a[0]) / l; for (let j = 0; j < n; j++) { const t = (j + .5) / n * PI * 2, c = Math.cos(t), s = Math.sin(t), u = Math.sign(c) * Math.abs(c) ** (2 / e) * w / 2, v = Math.sign(s) * Math.abs(s) ** (2 / e) * h / 2; pos.push(u, y + v * tz, z - v * ty); } });
  for (let i = 0; i < m - 1; i++) for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n; idx.push(a, b, a + n, b, b + n, a + n); }
  for (const [i, f] of [[0, 0], [m - 1, 1]]) { const c = pos.length / 3; pos.push(0, rings[i][1], rings[i][0]); for (let j = 0; j < n; j++) { const a = i * n + j, b = i * n + (j + 1) % n; f ? idx.push(c, a, b) : idx.push(c, b, a); } }
  return make(pos, idx);
}
const thin = (r, lo) => lo && r.length > 3 ? r.filter((_, i) => i % 2 === 0 || i === r.length - 1) : r;

// an automatic scooter; the nose points to z+, the rider's hips belong at z -.27 and the grips at y 1.03
export function motor(k, x, z, ry, color, lo) {
  const id = 'mt' + (lo ? 'l' : ''), n = lo ? 6 : LITE ? 8 : 14, R = .262, DARK = 0x16181a, METAL = LITE ? 'plain' : 'metal', H = (key, mat, col, rings, e, nn = n) => k.geo(mat, once(id + key, () => hull(thin(rings, lo), nn, e)), col, 0, 0, 0, { sh: 1 });
  k.at(x, 0, z, ry, () => {
    for (const [a, t] of [[.63, .045], [-.6, .055]]) {
      k.geo('plain', once(id + 'ban' + t, () => new THREE.TorusGeometry(R - t, t, lo ? 4 : LITE ? 5 : 8, lo ? 9 : LITE ? 14 : 26).rotateY(PI / 2)), 0x141517, 0, R, a, { sh: 1 });
      if (lo) continue; k.geo('chrome', once('velg', () => new THREE.TorusGeometry(.168, .013, 4, LITE ? 12 : 24).rotateY(PI / 2)), 0x8f9496, 0, R, a, { sh: 1 }); k.cyl('chrome', .045, .045, .1, 0, R - .05, a, 0x8f9496, { rz: PI / 2, n: 8 });
      for (let i = 0; i < 5; i++) { const q = i / 5 * PI * 2 + a; k.box(METAL, .022, .13, .034, 0, R + Math.cos(q) * .1 - .065, a + Math.sin(q) * .1, 0x3a3d40, { rx: q, sh: 1 }); }
    }
    // tail and side covers, seat, floor board, leg shield, cowl
    H('ekor', 'gloss', color, [[-.93, .735, .05, .05], [-.84, .72, .15, .11], [-.68, .67, .24, .19], [-.46, .6, .29, .27], [-.24, .54, .28, .32], [-.06, .46, .25, .3], [.0, .42, .2, .2]]);
    H('jok', 'plain', 0x1b1c1f, [[-.8, .79, .13, .04], [-.7, .805, .22, .08], [-.5, .8, .27, .1], [-.32, .775, .27, .09], [-.12, .765, .22, .08], [-.02, .75, .13, .05]]);
    H('dek', 'plain', DARK, [[-.1, .33, .27, .1], [.08, .325, .32, .07], [.26, .33, .33, .08], [.36, .4, .32, .08]], 5);
    H('tameng', 'gloss', color, [[.36, .3, .2, .07], [.42, .42, .36, .1], [.4, .6, .41, .11], [.33, .78, .36, .1], [.25, .9, .24, .09]], 3);
    H('dalam', 'plain', DARK, [[.3, .4, .3, .06], [.32, .6, .34, .06], [.255, .78, .29, .06]], 4);
    H('kepala', 'gloss', color, [[.33, .95, .13, .07], [.29, .97, .25, .13], [.2, 1.0, .29, .13], [.12, 1.01, .2, .07]], 2.6);
    H('sepatbor', 'gloss', color, [[.94, .36, .06, .025], [.84, .485, .12, .05], [.68, .56, .14, .06], [.52, .53, .13, .06], [.41, .42, .1, .04]]);
    H('mesin', METAL, 0x4a4e51, [[-.72, .27, .13, .16], [-.5, .28, .19, .2], [-.24, .32, .2, .2], [-.08, .34, .16, .14]], 3);
    k.cyl('plain', .017, .017, .64, 0, .7, .15, DARK, { rz: PI / 2, n: 6 }); k.ball('glow', .06, 0, .955, .325, 0xfff1cc, { s: [1.7, .75, .45], sh: 1 }); k.ball('glow', .05, 0, .73, -.9, 0xa81008, { s: [1.5, .6, .6], sh: 1 });
    k.box('plain', .19, .11, .015, 0, .49, -.86, 0x111213, { rx: -.25, sh: 1 }); k.box('plain', .15, .035, .02, 0, .53, -.863, 0xe9e7df, { rx: -.25, sh: 1 }); if (lo) return;
    for (const s of [-1, 1]) {
      k.cyl('plain', .024, .024, .12, s * .27, .97, .15, 0x0c0d0e, { rz: PI / 2, n: 7 }); k.cyl('chrome', .02, .02, .36, s * .075, .27, .575, 0x9da2a4, { rx: -.36, n: 7 }); k.cyl('chrome', .022, .022, .3, s * .13, .32, -.6, 0xa03028, { rx: .22, n: 7 });
      k.cyl('plain', .007, .007, .2, s * .2, 1.02, .17, DARK, { rz: -s * .35, n: 4 }); k.ball('plain', .058, s * .245, 1.23, .16, DARK, { s: [1.15, .75, .3], sh: 1 }); k.ball('chrome', .05, s * .245, 1.23, .15, 0xb8c4cc, { s: [1.1, .7, .2], sh: 1 }); k.ball('glow', .026, s * .15, .8, .325, 0xd9760f, { s: [1, 1.6, .7], sh: 1 }); k.ball('glow', .022, s * .11, .7, -.86, 0xd9760f, { sh: 1 });
    }
    H('knalpot', METAL, 0x2a2c2e, [[-.95, .37, .07, .07], [-.88, .36, .1, .1], [-.55, .3, .1, .1], [-.42, .27, .04, .04]]); const q = k.p[METAL].pos, v = q.length; for (let i = v - once(id + 'knalpot').attributes.position.count * 3; i < v; i += 3) { const c = Math.cos(ry), s = Math.sin(ry); q[i] += c * .17; q[i + 2] -= s * .17; }
    k.box('plain', .08, .012, .24, 0, .815, -.83, DARK, { sh: 1 }); k.box('plain', .1, .16, .012, 0, .3, -.89, DARK, { rx: .1, sh: 1 });
  });
}

// ramp, flat bed and a low cab. The runner stands on it: ramp from z 8 to 3, deck at 1.75 up to z -8.
export function truck(k, color) {
  const DARK = 0x17191b, STEEL = 0x54595d, WR = .48, tire = (x, z, twin) => {
    const s = Math.sign(x), n = LITE ? 14 : 26; k.geo('plain', once('banT', () => new THREE.LatheGeometry([[.27, -.15], [.44, -.15], [WR, -.11], [WR, .11], [.44, .15], [.27, .15]].map(p => new THREE.Vector2(...p)), n)), 0x151618, x, WR, z, { rz: PI / 2, sh: 1 }); if (twin) k.geo('plain', once('banT'), 0x151618, x - s * .33, WR, z, { rz: PI / 2, sh: 1 });
    k.geo('metal', once('dishT', () => new THREE.CylinderGeometry(.28, .2, .05, n)), 0xb9b2a4, x + s * (twin ? .04 : .11), WR, z, { rz: -s * PI / 2, sh: 1 }); k.cyl('metal', .09, .11, .1, x + s * (twin ? .09 : .15), WR - .05, z, 0x7a2a20, { rz: PI / 2, n: 10 });
    if (!LITE) for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; k.cyl('chrome', .014, .014, .04, x + s * (twin ? .07 : .14), WR + Math.cos(a) * .16 - .02, z + Math.sin(a) * .16, 0x8d9294, { rz: PI / 2, n: 5 }); }
  };
  // ramp: planks between two steel rails
  const rx = .345, up = (t, off = 0) => [.12 + t * 1.6 + off * Math.cos(rx), 7.86 - t * 4.72 + off * Math.sin(rx)];
  for (let i = 0; i < 3; i++) k.box('wood', .54, .07, 5.05, (i - 1) * .56, .83, 5.5, [0xb98b52, 0xa97c46, 0xc2955c][i], { rx }); for (const s of [-1, 1]) k.box('metal', .07, .15, 5.1, s * .88, .8, 5.5, 0xd9a21c, { rx }); for (let i = 0; i < 11; i++) { const [y, z] = up((i + .5) / 11, .02); k.box('metal', 1.66, .035, .05, 0, y, z, STEEL, { rx, sh: 1 }); }
  // deck of planks on a steel frame
  for (let i = 0; i < 5; i++) k.box('wood', .4, .09, 9.1, (i - 2) * .415, 1.66, -1.5, [0xa8794a, 0xb38450, 0x9c6f42, 0xae7f4c, 0xa3754a][i]); k.box('metal', 2.0, .1, 9.0, 0, 1.55, -1.5, 0x2b2e31); for (const s of [-1, 1]) k.box('metal', .11, .24, 10.9, s * .42, 1.0, -2.5, 0x24272a); for (let i = 0; i < 10; i++) k.box('metal', 2.06, .12, .1, 0, 1.44, 2.6 - i * .92, 0x34383b);
  // painted side boards with posts, reflectors and an under-ride guard
  for (const s of [-1, 1]) {
    k.box('wood', .05, .2, 9.1, s * 1.045, 1.53, -1.5, color); k.box('wood', .05, .19, 9.1, s * 1.045, 1.31, -1.5, 0xf0e3c4); k.box('wood', .05, .16, 9.1, s * 1.045, 1.12, -1.5, 0x1f5f8a); for (let i = 0; i < 9; i++) { k.box('metal', .045, .7, .09, s * 1.085, 1.08, 2.7 - i * 1.05, 0x2b2e31); if (i % 2) k.box('glow', .02, .05, .12, s * 1.11, 1.22, 2.7 - i * 1.05, 0xb85a08); }
    k.box('metal', .04, .07, 3.0, s * 1.0, .78, -2.1, 0xd8d5cc); k.box('metal', .04, .07, 3.0, s * 1.0, .56, -2.1, 0xd8d5cc); for (const z of [-.8, -3.4]) k.box('metal', .04, .62, .06, s * .98, .54, z, STEEL);
    for (const z of [1.9, .85]) tire(s * .88, z, 1); tire(s * .88, -4.55, 1); tire(s * .86, -6.75, 0); k.box('plain', .5, .5, .03, s * .8, .28, 2.52, 0x101112); k.box('plain', .3, .1, .035, s * .8, .42, 2.525, 0xe9e2cf, { sh: 1 });
    // tail lamps, bumper stripes
    k.box('plain', .4, .17, .06, s * .78, 1.13, 3.1, DARK); [[0xb0120a, 0], [0xd9760f, 1], [0xe9e4d6, 2]].forEach(([c, i]) => k.box('glow', .1, .11, .03, s * (.91 - i * .125), 1.16, 3.13, c, { sh: 1 }));
  }
  for (let i = 0; i < 12; i++) k.box('gloss', .177, .15, .05, -.97 + i * .1765, 1.58, 3.1, i & 1 ? 0x18191b : 0xffc414); k.box('metal', 2.06, .3, .08, 0, 1.3, 3.05, 0x2b2e31); k.box('metal', 1.9, .12, .1, 0, .62, 3.0, 0xd8d5cc); for (const s of [-1, 1]) k.box('metal', .08, .45, .08, s * .5, .7, 3.0, STEEL); k.box('plain', .5, .17, .03, 0, .9, 3.06, 0xf4f1ea, { sh: 1 }); k.box('plain', .4, .07, .035, 0, .95, 3.06, 0x17181a, { sh: 1 });
  k.geo('metal', once('tangki', () => new THREE.CylinderGeometry(.24, .24, 1.1, LITE ? 10 : 18)), 0x8d9294, .72, .72, -5.6 + .15, { rx: PI / 2 }); k.box('metal', .5, .4, .8, -.75, .55, -5.45, 0x34383b);
  // cab
  const side = (zs, s, off) => { const g = new THREE.BufferGeometry(), p = zs.flatMap(([z, y]) => [s * off, y, z]), t = []; for (let i = 1; i < zs.length - 1; i++) s > 0 ? t.push(0, i, i + 1) : t.push(0, i + 1, i); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(t); g.computeVertexNormals(); return g; };
  k.geo('gloss', once('kabin', () => hull([[-8.06, .78, 1.86, .5], [-8.03, .84, 1.98, .76], [-7.9, .94, 2.05, .98], [-7.62, 1.05, 2.07, 1.24], [-7.42, 1.09, 2.07, 1.34], [-6.4, 1.09, 2.07, 1.34], [-6.22, 1.08, 2.0, 1.3]], LITE ? 16 : 28, 9, true)), color, 0, 0, 0, { sh: 1 });
  for (const s of [-1, 1]) {
    k.geo('glass', once('kaca' + s, () => side([[-6.62, 1.16], [-6.62, 1.62], [-7.36, 1.62], [-7.68, 1.2]], -s, -1.042)), 0x1d2429, 0, 0, 0, { sh: 1 }); k.box('plain', .012, .95, .014, s * 1.034, .62, -6.52, 0x0c0d0e, { sh: 1 }); k.box('plain', .012, .5, .014, s * 1.034, .62, -7.45, 0x0c0d0e, { sh: 1 }); k.box('chrome', .03, .035, .16, s * 1.045, 1.0, -6.68, 0xb9bdbf);
    k.box('plain', .05, .34, .16, s * 1.2, 1.22, -7.68, DARK); k.box('metal', .16, .03, .03, s * 1.11, 1.5, -7.62, DARK); k.box('glow', .34, .15, .04, s * .74, .68, -8.06, 0xfff0cf, { sh: 1 }); k.box('plain', .03, .16, .82, s * 1.03, .62, -6.75, DARK);
  }
  k.geo('plain', once('karet', () => make([-.93, 1.33, -8.02, .93, 1.33, -8.02, .86, 1.79, -7.5, -.86, 1.79, -7.5], [0, 2, 1, 0, 3, 2])), DARK, 0, 0, 0, { sh: 1 }); k.geo('glass', once('depan', () => make([-.88, 1.37, -8.0, .88, 1.37, -8.0, .82, 1.775, -7.54, -.82, 1.775, -7.54], [0, 2, 1, 0, 3, 2])), 0x1d2429, 0, .012, -.012, { sh: 1 }); k.box('plain', 1.1, .16, .04, 0, .68, -8.07, DARK, { sh: 1 }); k.box('metal', 2.06, .2, .16, 0, .4, -8.0, 0xd8d5cc); k.box('plain', .46, .13, .03, 0, .43, -8.09, 0xf4f1ea, { sh: 1 });
}
