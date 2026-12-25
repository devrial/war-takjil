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
