// People are modelled as distance fields, meshed with surface nets, then skinned to a small rig.
import * as THREE from 'three';
import { LITE, MAT, vnoise, lerp, clamp } from './gfx.js';

const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const cap = (x, y, z, a, b, ra, rb) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - lerp(ra, rb, t);
};
const ell = (x, y, z, c, r) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k = Math.hypot(a, b, d); return (k - 1) * Math.min(r[0], r[1], r[2]); };
const rbox = (x, y, z, c, h, r) => { const a = Math.abs(x - c[0]) - h[0] + r, b = Math.abs(y - c[1]) - h[1] + r, d = Math.abs(z - c[2]) - h[2] + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - r; };

export function nets(f, mn, mx, c) {
  const nx = Math.ceil((mx[0] - mn[0]) / c) + 1, ny = Math.ceil((mx[1] - mn[1]) / c) + 1, nz = Math.ceil((mx[2] - mn[2]) / c) + 1, sx = 1, sy = nx, sz = nx * ny;
  const g = new Float32Array(sz * nz), id = new Int32Array(sz * nz).fill(-1), pos = [], nor = [], idx = [];
  for (let k = 0, i = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let l = 0; l < nx; l++, i++) g[i] = f(mn[0] + l * c, mn[1] + j * c, mn[2] + k * c);
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], e = c * .8;
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let l = 0; l < nx - 1; l++) {
    const b = l + j * sy + k * sz, q = [g[b], g[b + 1], g[b + sy], g[b + sy + 1], g[b + sz], g[b + sz + 1], g[b + sz + sy], g[b + sz + sy + 1]];
    let m = 0; for (let i = 0; i < 8; i++) if (q[i] < 0) m |= 1 << i; if (!m || m === 255) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (const [a, d] of E) if ((q[a] < 0) !== (q[d] < 0)) { const t = q[a] / (q[a] - q[d]); x += lerp(a & 1, d & 1, t); y += lerp(a >> 1 & 1, d >> 1 & 1, t); z += lerp(a >> 2, d >> 2, t); n++; }
    x = mn[0] + (l + x / n) * c; y = mn[1] + (j + y / n) * c; z = mn[2] + (k + z / n) * c; id[b] = pos.length / 3; pos.push(x, y, z);
    const gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e), L = Math.hypot(gx, gy, gz) || 1; nor.push(gx / L, gy / L, gz / L);
  }
  const quad = (i, a, b, c2) => {
    const p = g[i] < 0, q = g[i + a] < 0; if (p === q) return; const v = [id[i], id[i - b], id[i - b - c2], id[i - c2]]; if (v.some(t => t < 0)) return;
    if (p) idx.push(v[0], v[1], v[2], v[0], v[2], v[3]); else idx.push(v[2], v[1], v[0], v[3], v[2], v[0]);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let l = 1; l < nx - 1; l++) { const i = l + j * sy + k * sz; quad(i, sx, sy, sz); quad(i, sy, sz, sx); quad(i, sz, sx, sy); }
  return { pos, nor, idx };
}

/* ---------- playable characters ---------- */
const T = .32, sT = Math.sin(T), cT = Math.cos(T);
// Women get their own rig: narrower shoulders, finer arms. Everything else (poses, joints, names) is shared.
const makeRig = (sh, up, fo) => {
const B = {}; const def = (n, par, x, y, z = 0) => B[n] = { par, p: [x, y, z] };
def('hips', null, 0, .94); def('spine', 'hips', 0, 1.08); def('chest', 'spine', 0, 1.24); def('neck', 'chest', 0, 1.47); def('head', 'neck', 0, 1.55);
for (const [s, k] of [['L', -1], ['R', 1]]) {
  const S = [k * sh, 1.415, 0], E = [S[0] + k * sT * up, S[1] - cT * up, 0], W = [E[0] + k * sT * fo, E[1] - cT * fo, 0];
  def('ua' + s, 'chest', ...S); def('fa' + s, 'ua' + s, ...E); def('ha' + s, 'fa' + s, ...W);
  def('th' + s, 'hips', k * .092, .9); def('sh' + s, 'th' + s, k * .098, .49, -.008); def('ft' + s, 'sh' + s, k * .1, .085, .01);
}
const P = n => B[n].p;
const TIP = { hips: [0, 1.04, 0], spine: P('chest'), chest: [0, 1.44, 0], neck: P('head'), head: [0, 1.7, 0] };
for (const s of 'LR') { const k = s === 'L' ? -1 : 1; Object.assign(TIP, { ['ua' + s]: P('fa' + s), ['fa' + s]: P('ha' + s), ['ha' + s]: [P('ha' + s)[0] + k * .03, P('ha' + s)[1] - .09, 0], ['th' + s]: P('sh' + s), ['sh' + s]: P('ft' + s), ['ft' + s]: [k * .1, .03, -.14] }); }
return { B, P, TIP };
};
const RIG = [makeRig(.185, .28, .25), makeRig(.138, .262, .235)], NAMES = Object.keys(RIG[0].B);

const both = f => (x, y, z) => f(Math.abs(x), y, z);
const fold = (x, y, z, a) => a * (vnoise(x * 26 + 9, y * 13 + z * 21, 512, 3) - .5) + a * .32 * Math.sin(y * 41 + x * 25 + z * 34 + 5 * vnoise(x * 9 + 9, y * 7 + z * 9 + 9, 512, 6));

function parts(o) {
  const w = o.w, long = w || o.sleeve, { P } = RIG[w ? 1 : 0];
  const E = P('faR'), S = P('uaR'), W = P('haR'), K = P('shR'), A = P('ftR'), skin = w ? 0xdba27c : 0xb87750, out = [];
  const add = (f, mn, mx, c, col, bones, split) => out.push({ f, mn, mx, c: c * (o.q ?? 1), col, bones, split }), sym = (...a) => add(both(a[0]), ...a.slice(1));
  const LEG = ['hips', 'thL', 'shL', 'thR', 'shR'], ARM = ['chest', 'spine', 'uaL', 'faL', 'uaR', 'faR'];
  // trousers
  sym((x, y, z) => {
    let d = cap(x, y, z, [.088, .92, .012], K, .098, .068); d = smin(d, cap(x, y, z, K, [A[0], .1, .012], .068, w ? .066 : .062), .05);
    d = smin(d, ell(x, y, z, [.05, .95, .02], [.135, .13, .115]), .07); if (w) d = Math.max(d + .03 * clamp((y - .56) / .12), y - .84); return Math.max(d + fold(x, y, z, .007), .075 - y);
  }, [-.27, .05, -.2], [.27, 1.1, .2], .012, o.pants ?? (w ? 0x2a2530 : 0x20293a), LEG);
  // shirt or tunic
  const hem = w ? .47 : .865;
  sym((x, y, z) => {
    const zz = z / .7; let d;
    if (w) {
      d = cap(x, y, zz, [.01, 1.09, .01], [.03, 1.33, .01], .108, .118); d = smin(d, cap(x, y, z, [.02, 1.4, .012], [.112, 1.395, .008], .068, .056), .07);
      d = smin(d, cap(x, y, zz, [.035, .9, .015], [.01, 1.08, .01], .15, .105), .07); d = smin(d, cap(x, y, z / .8, [.02, .42, .01], [.02, .88, .012], .235, .15), .07);
    } else { d = cap(x, y, zz, [.02, .97, .01], [.045, 1.32, .01], .142, .142); d = smin(d, cap(x, y, z, [.03, 1.4, .012], [.16, 1.405, .008], .075, .068), .07); d = smin(d, cap(x, y, zz, [.03, .85, .02], [.02, 1, .01], .152, .142), .06); }
    d = Math.max(d, hem - y); let s = w ? cap(x, y, z, S, E, .05, .044) : cap(x, y, z, S, E, .066, .056); if (long) s = smin(s, cap(x, y, z, E, [W[0], W[1] + .01, 0], w ? .043 : .055, w ? .047 : .046), .03);
    else s = Math.max(s, (E[1] - .035) - y); d = smin(d, s, .055); return d * .85 + fold(x, y, z, .008);
  }, [-.48, w ? .42 : .55, w ? -.26 : -.22], [.48, 1.52, w ? .27 : .22], .012, w ? o.shirt ?? 0x0f7a70 : (x, y) => Math.abs(x) > .2 && y < E[1] + .012 ? o.shirt2 ?? 0x7fb4d8 : o.shirt ?? 0x9fcbe8, [...ARM, 'hips', 'thL', 'thR'], w);
  if (!w) sym((x, y, z) => Math.max(Math.hypot(Math.hypot(x, (z - .004) * 1.05) - .066, (y - 1.485) * .7) - .014, 0) - .004, [-.12, 1.44, -.12], [.12, 1.53, .12], .009, o.shirt ?? 0x9fcbe8, ['chest', 'neck']);
  if (o.sarong) sym((x, y, z) => { const zz = z / .74; let d = cap(x, y, zz, [.05, .48, .01], [.02, .98, .01], .225, .15); d = Math.max(d, .5 - y, y - 1.0); return d * .85 + fold(x, y, z, .014); }, [-.34, .44, -.26], [.34, 1.06, .26], .013, (x, y, z) => { const a = Math.atan2(x, z) * 5; return Math.abs(a - Math.round(a)) < .13 || Math.abs((y * 11) % 1 - .5) < .1 ? o.sarong2 : o.sarong; }, ['hips', 'spine', 'thL', 'thR']);
  // forearms and hands
  const hand = (x, y, z) => { let d = ell(x, y, z, [W[0] + .018, W[1] - .05, -.004], [.026, .052, .04]); d = smin(d, cap(x, y, z, [W[0] + .03, W[1] - .08, -.006], [W[0] + .025, W[1] - .115, -.03], .024, .017), .03); return smin(d, cap(x, y, z, [W[0] + .006, W[1] - .03, -.03], [W[0] + .004, W[1] - .075, -.05], .013, .01), .015); };
  sym((x, y, z) => smin(cap(x, y, z, E, W, w ? .034 : .043, w ? .023 : .029), hand(x, y, z) + (w ? .006 : 0), .03), [-.5, .72, -.12], [.5, 1.2, .12], .0085, skin, ['uaL', 'faL', 'haL', 'uaR', 'faR', 'haR']);
  // head and neck
  add((x, y, z) => {
    const ax = Math.abs(x); let d = ell(x, y, z, [0, 1.655, .002], [.077, .1, .094]); d = smin(d, ell(x, y, z, [0, w ? 1.606 : 1.6, -.03], w ? [.043, .058, .06] : [.055, .062, .062]), .05); d = smin(d, cap(x, y, z, [0, 1.42, .015], [0, 1.58, .008], .057, .052), .03);
    d = smin(d, ell(ax, y, z, [.079, 1.64, .008], [.012, .03, .02]), .012); d = smin(d, w ? cap(x, y, z, [0, 1.65, -.088], [0, 1.632, -.1], .006, .0095) : cap(x, y, z, [0, 1.655, -.09], [0, 1.63, -.107], .009, .014), .014); return d;
  }, [-.12, 1.4, -.15], [.12, 1.78, .13], w ? .0062 : .009, (x, y, z) => { const ax = Math.abs(x);
    if (w) { // larger eyes with a lash line, thin arched brows, fuller lips
      if (z > -.06) return skin; const ex = (ax - .032) / .0145, ey = (y - 1.657) / .0095, e = Math.hypot(ex, ey); if (e < 1) return Math.hypot(ex * 1.7, ey) < 1 ? 0x1a100c : 0xf3ece2; if (e < 1.5 && ey > 0) return 0x1a100c;
      if (Math.abs(y - 1.684 + (ax - .034) ** 2 * 14) < .0032 && ax > .016 && ax < .05) return 0x4a3024; if (Math.abs(y - 1.597) < .0085 * (1 - (ax / .023) ** 2)) return 0xb56a5a; return Math.hypot(ax - .045, y - 1.625) < .014 ? 0xdb997a : skin;
    }
    return z < -.07 && Math.hypot((ax - .031) * 1, (y - 1.655) * 1.6) < .012 ? 0x17100d : z < -.07 && Math.abs(y - 1.685 + ax * .1) < .006 && ax > .015 && ax < .048 ? 0x2a1a12 : z < -.07 && Math.abs(y - 1.592 - ax * ax * 5) < .005 && ax < .026 ? 0x8d4a3c : skin; }, ['chest', 'neck', 'head']);
  if (o.helm) add((x, y, z) => { const d = ell(x, y, z, [0, 1.675, .008], [.135, .145, .152]); return Math.max(d, -ell(x, y, z, [0, 1.64, -.17], [.1, .07, .1])); }, [-.17, 1.48, -.2], [.17, 1.87, .2], .0095, (x, y) => Math.abs(y - 1.69) < .011 ? 0xf4f1ea : o.helm, ['head']);
  if (o.helm) out.at(-1).helm = 1;
  if (o.peci) add((x, y, z) => { const d = Math.max(Math.hypot(x / .092, (z - .012) / .108) - 1, 0) * .1 + (Math.hypot(x / .092, (z - .012) / .108) < 1 ? (Math.hypot(x / .092, (z - .012) / .108) - 1) * .1 : 0); return Math.max(d, 1.7 - y, y - 1.79) - .004; }, [-.13, 1.66, -.14], [.13, 1.83, .16], .009, 0x15161a, ['head']);
  if (!w && !o.helm) add((x, y, z) => {
    let d = ell(x, y, z, [0, 1.672, .012], [.088, .098, .101]); d = smin(d, ell(x, y, z, [.012, 1.75, -.045], [.062, .028, .05]), .03); const cut = .11 - (z + .06) * .7 - (y - 1.6); d = Math.max(d, cut * .55 - .025);
    return d - .007 * Math.sin(x * 95 + z * 60 + y * 40) * (.5 + vnoise(x * 60 + 9, z * 60 + 9, 512)) * .6;
  }, [-.12, 1.55, -.14], [.12, 1.81, .14], .008, 0x1a1412, ['head', 'neck']);
  else if (w) add((x, y, z) => {
    let d = ell(x, y, z, [0, 1.66, .014], [.096, .115, .112]); d = smin(d, cap(x, y, z, [0, 1.6, .03], [0, 1.47, .025], .08, .084), .05);
    d = smin(d, ell(x, y, z, [0, 1.375, .02], [.172, .15, .142]), .08); d = Math.max(d, -(ell(x, y, z, [0, 1.647, -.12], [.063, .087, .09]))); return Math.max(d, 1.245 + Math.abs(x) * .45 - y) + fold(x, y, z, .009);
  }, [-.29, 1.2, -.22], [.29, 1.82, .27], .01, o.veil ?? 0xf0d9c4, ['head', 'neck', 'chest']);
  // backpack with pocket and straps
  const bag = o.bag ?? (w ? 0xd9962a : 0xc4361f), bagD = o.bagD ?? (w ? 0x8d5c14 : 0x7c1d10), pack = o.bag !== 0;
  out.p0 = out.length; const bs = w ? .84 : 1; if (pack) add((X, Y, Z) => {
    const x = X / bs, y = (Y - 1.3) / bs + 1.3, z = (Z - .125) / bs + .125;
    let d = rbox(x, y, z, [0, 1.23, .205], [.142, .2, .078], .06); d = smin(d, rbox(x, y, z, [0, 1.15, .275], [.108, .095, .045], .035), .012); d = Math.min(d, Math.hypot(Math.hypot(x, y - 1.435) - .03, z - .2) - .008);
    return d + Math.abs(Math.hypot(x, (y - 1.25) * .8) - .13) * 0 - (Math.abs(y - 1.3) < .006 ? .004 : 0) + fold(x, y, z, .005);
  }, [-.17, 1.0, .09], [.17, 1.49, .34], .0095, (x, y, z) => Math.abs(y - 1.3) < .009 || (z > .28 && Math.abs(y - 1.215) < .007) ? bagD : y > 1.32 && y < 1.338 && z > .22 ? 0xf5f1e6 : bag, ['chest']);
  if (pack) sym((X, Y, z) => { const x = w ? X / .8 : X, y = w ? Y + .045 : Y; let d = cap(x, y, z, [.095, 1.43, .13], [.105, 1.487, .02], .02, .02); d = Math.min(d, cap(x, y, z, [.105, 1.487, .02], [.112, 1.38, -.105], .02, .02), cap(x, y, z, [.112, 1.38, -.105], [.13, 1.14, -.09], .02, .016), cap(x, y, z, [.13, 1.14, -.09], [.14, 1.1, .12], .015, .013)); return d; }, [-.18, 1.06, -.15], [.18, 1.53, .17], .011, bagD, ['chest', 'spine']);
  out.p1 = out.length;
  // trainers
  sym((x, y, z) => { let d = rbox(x, y, z, [A[0], .045, -.035], [.044, .045, .135], .038); d = smin(d, ell(x, y, z, [A[0], .085, .03], [.046, .055, .062]), .04); d = smin(d, ell(x, y, z, [A[0], .05, -.11], [.045, .04, .06]), .03); return Math.max(d, .004 - y); },
    [-.17, -.01, -.2], [.17, .16, .13], .0085, (x, y, z) => y < .032 ? 0xf4f1ea : (z > .055 && y > .06) ? 0xffc23d : o.shoe ?? (w ? 0xe8e3da : 0x2b3340), ['ftL', 'ftR']);
  return out;
}

// carrier bag that fills up as takjil is collected
export function bagMesh() {
  const kr = nets((x, y, z) => { let d = ell(x, y, z, [0, -.2, 0], [.1, .12, .075]); d = smin(d, cap(x, y, z, [0, -.12, 0], [0, -.01, 0], .05, .01), .06); return d + .012 * Math.sin(x * 70 + y * 45) * Math.sin(z * 60 + y * 30); }, [-.14, -.35, -.12], [.14, .03, .12], .013);
  const kg = new THREE.BufferGeometry(); kg.setAttribute('position', new THREE.Float32BufferAttribute(kr.pos, 3)); kg.setAttribute('normal', new THREE.Float32BufferAttribute(kr.nor, 3)); kg.setAttribute('color', new THREE.Float32BufferAttribute(kr.pos.map((_, i) => [.75, .04, .05][i % 3]), 3)); kg.setIndex(kr.idx);
  const bag = new THREE.Mesh(kg, MAT.gloss); bag.castShadow = true; bag.position.set(-.02, -.09, -.02); bag.scale.setScalar(.001); return bag;
}
// a backpack or a helmet on its own, for characters that come from a file
export function partGeo(o) {
  const w = o.w, all = parts(o), pos = [], nor = [], col = [], idx = [], c = new THREE.Color();
  for (const q of (o.helm ? all.filter(q => q.helm) : all.slice(all.p0, all.p1))) { q.strap = !o.helm && q.bones.length > 1; if (q.strap && w) continue; // a veil covers the straps
    const m = nets(q.f, q.mn, q.mx, q.c * (LITE ? 1.7 : 1.2)), b = pos.length / 3; for (let i = 0; i < m.pos.length; i += 3) { const p = [m.pos[i], m.pos[i + 1], m.pos[i + 2]]; pos.push(...p); nor.push(m.nor[i], m.nor[i + 1], m.nor[i + 2]); c.set(typeof q.col === 'function' ? q.col(...p) : q.col); col.push(c.r, c.g, c.b); } for (let i = 0; i < m.idx.length; i += 3) { const t = m.idx.slice(i, i + 3); if (!q.strap || t.every(v => m.pos[v * 3 + 2] < .015)) for (const v of t) idx.push(v + b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); return g;
}

export function makeRunner(o) {
  if (typeof o !== 'object') o = { w: o };
  const { B, P, TIP } = RIG[o.w ? 1 : 0], seg = (p, n) => cap(p[0], p[1], p[2], P(n), TIP[n], 0, 0);
  const pos = [], nor = [], col = [], si = [], sw = [], idx = [], c = new THREE.Color();
  for (const q of parts(o)) {
    const m = nets(q.f, q.mn, q.mx, q.c * (LITE ? 1.7 : 1)), base = pos.length / 3;
    for (let i = 0; i < m.pos.length; i += 3) {
      const p = [m.pos[i], m.pos[i + 1], m.pos[i + 2]]; pos.push(...p); nor.push(m.nor[i], m.nor[i + 1], m.nor[i + 2]);
      c.set(typeof q.col === 'function' ? q.col(...p) : q.col); col.push(c.r, c.g, c.b);
      const near = q.split && p[1] < 1.24 && Math.min(seg(p, 'uaL'), seg(p, 'faL'), seg(p, 'uaR'), seg(p, 'faR')) < .064, list = q.split && p[1] < 1.24 ? q.bones.filter(n => /^[uf]a/.test(n) === near) : q.bones, o = list.map(n => [NAMES.indexOf(n), 1 / Math.pow(Math.max(seg(p, n), .004), 5)]).sort((a, b) => b[1] - a[1]).slice(0, 4); while (o.length < 4) o.push([0, 0]);
      const s = o.reduce((a, b) => a + b[1], 0); for (const [a, b] of o) { si.push(a); sw.push(b / s); }
    }
    for (const i of m.idx) idx.push(i + base);
  }
  const g = new THREE.BufferGeometry(), F = (n, a, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); F('position', pos, 3); F('normal', nor, 3); F('color', col, 3); F('skinWeight', sw, 4); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setIndex(idx);
  const bones = {}, list = NAMES.map(n => { const b = bones[n] = new THREE.Bone(), d = B[n], q = d.par ? P(d.par) : [0, 0, 0]; b.name = n; b.position.set(d.p[0] - q[0], d.p[1] - q[1], d.p[2] - q[2]); return b; });
  NAMES.forEach(n => B[n].par && bones[B[n].par].add(bones[n]));
  const mesh = new THREE.SkinnedMesh(g, MAT.body); mesh.add(bones.hips); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(list)); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  const bag = bagMesh(); bones.haL.add(bag);
  const root = new THREE.Group(); root.add(mesh); return { root, mesh, bones, bag, w: o.w ? 1 : 0, pose: new Float32Array(NAMES.length * 3 + 2) };
}

/* Poses are flat arrays: 3 angles per joint, then hip height and body pitch. */
const I = Object.fromEntries(NAMES.map((n, i) => [n, i * 3])), N = NAMES.length * 3;
const set = (a, n, x = 0, y = 0, z = 0) => { a[I[n]] = x; a[I[n] + 1] = y; a[I[n] + 2] = z; };
const arms = (a, l, r, el, er, zl = .06, zr = .06) => { set(a, 'uaL', l, 0, T - zl); set(a, 'uaR', r, 0, -T + zr); set(a, 'faL', el); set(a, 'faR', er); };
// One sprinting leg over a full stride, in degrees: [moment, thigh forward, knee bend, toes up]. The foot lands at 0 and leaves the road at .22.
const LEG = [[0, 27, 26, 2], [.07, 12, 36, 14], [.15, -5, 30, 4], [.22, -17, 27, -28], [.32, -13, 88, -32], [.42, 8, 126, -20], [.52, 33, 120, -4], [.62, 50, 92, 6], [.70, 53, 64, 10], [.80, 46, 38, 8], [.90, 36, 24, 6]];
const curve = Array.from({ length: 64 }, (_, i) => { // smooth closed curve through the keys
  const t = i / 64, n = LEG.length; let k = 0; while (k < n - 1 && LEG[k + 1][0] <= t) k++; const at = j => { const q = LEG[(j + n) % n]; return [q[0] + Math.floor(j / n), q[1], q[2], q[3]]; }, a = at(k - 1), b = at(k), c = at(k + 1), d = at(k + 2), h = c[0] - b[0], u = (t - b[0]) / h;
  return [1, 2, 3].map(j => { const m0 = (c[j] - a[j]) / (c[0] - a[0]) * h, m1 = (d[j] - b[j]) / (d[0] - b[0]) * h; return ((2 * u ** 3 - 3 * u * u + 1) * b[j] + (u ** 3 - 2 * u * u + u) * m0 + (3 * u * u - 2 * u ** 3) * c[j] + (u ** 3 - u * u) * m1) * Math.PI / 180; });
});
const legAt = (t, j) => { t = (t - Math.floor(t)) * 64; const i = t | 0; return curve[i][j] + (curve[(i + 1) % 64][j] - curve[i][j]) * (t - i); };
export const POSE = {
  // g: how far the limbs reach, less than 1 in long clothes so the cloth does not stretch. near: how much the thighs lean in under the body
  sprint(a, p, g = 1, near = .09, plumb = 0) {
    a.fill(0); const s = Math.sin(p - .15), yaw = .07 * s, roll = .05 * Math.cos(p);
    for (const [n, o, d] of [['L', .45, 1], ['R', .95, -1]]) {
      const t = p / (2 * Math.PI) + o, th = legAt(t, 0) * g + .06, k = legAt(t, 1) * (.35 + .65 * g), z = d * near;
      // plumb: cancel the sideways drift from thigh, hip turn and hip tilt, so the shin swings straight back; its value also turns the toes forward
      set(a, 'th' + n, th, 0, z); set(a, 'sh' + n, -k, 0, plumb ? yaw * Math.sin(th - k) - roll * Math.cos(th - k) - z * Math.cos(k) : 0); set(a, 'ft' + n, legAt(t, 2), -d * plumb);
    }
    set(a, 'hips', 0, yaw, roll); set(a, 'spine', -.11, -.09 * s); set(a, 'chest', -.13, -.27 * s, -.04 * Math.cos(p)); set(a, 'neck', .1, .1 * s); set(a, 'head', .13, .13 * s);
    // elbows stay bent and close to the ribs, hands travel between the hip and the lower chest
    arms(a, -.42 - .62 * s, -.42 + .62 * s, 1.72 - .16 * s, 1.72 + .16 * s, .05, .05); a[I.faL + 2] = .42; a[I.faR + 2] = -.42; a[N + 1] = -.12;
  },
  run(a, p, k = 1, w = 0) {
    a.fill(0); const s = Math.sin(p), leg = (n, q) => { const S = Math.sin(q); set(a, 'th' + n, .28 * k + (S > 0 ? .98 : .72) * S * k); set(a, 'sh' + n, -(.22 + 1.62 * Math.pow(Math.max(0, Math.cos(q + .3)), 1.4)) * k); set(a, 'ft' + n, -.55 * Math.max(0, -Math.sin(q + .35)) * k + .12 * Math.max(0, S)); };
    leg('L', p); leg('R', p + Math.PI); set(a, 'hips', 0, .16 * s, .05 * Math.cos(p)); set(a, 'spine', -.1, -.12 * s); set(a, 'chest', -.1, -.24 * s, -.03 * Math.cos(p)); set(a, 'neck', .08, .1 * s); set(a, 'head', .08, .1 * s);
    if (w) { arms(a, -.12 - .6 * s, -.12 + .6 * s, 1.75 - .22 * s, 1.75 + .22 * s, .2, .2); set(a, 'hips', 0, .13 * s, .085 * Math.cos(p)); set(a, 'chest', -.06, -.17 * s, -.06 * Math.cos(p)); }
    else arms(a, -.25 - .85 * s, -.25 + .85 * s, 1.45 - .35 * s, 1.45 + .35 * s, .1, .1); a[N] = .055 * Math.cos(p * 2 + .6) - .03; a[N + 1] = -.1;
  },
  jump(a, v) { a.fill(0); set(a, 'thL', 1.25); set(a, 'shL', -1.35); set(a, 'thR', -.35); set(a, 'shR', -.7 - v * .3); set(a, 'ftR', -.5); set(a, 'ftL', -.2); set(a, 'spine', -.12); set(a, 'chest', -.05); arms(a, .5, -.6, .6, .7, .68, .68); a[N + 1] = -.12; set(a, 'head', .12); },
  slide(a) { a.fill(0); set(a, 'thL', 1.55); set(a, 'shL', -.35); set(a, 'thR', 1.75); set(a, 'shR', -1.75); set(a, 'ftL', .2); set(a, 'spine', -.12); set(a, 'chest', -.18); set(a, 'neck', -.25); set(a, 'head', -.25); arms(a, -.9, .5, .5, .7, .45, 1.05); a[N] = -.72; a[N + 1] = .52; },
  fall(a, t) { a.fill(0); const w = Math.sin(t * 22); set(a, 'thL', .9 + w * .25); set(a, 'shL', -1.2); set(a, 'thR', .1 - w * .25); set(a, 'shR', -.9); set(a, 'spine', -.45); set(a, 'chest', -.3, w * .2); set(a, 'head', .4); arms(a, 1.5 + w * .4, 1.3 - w * .4, .5, .4, .6, .6); a[N] = -.2; a[N + 1] = -.42; },
  tuck(a, t) { a.fill(0); const w = Math.sin(t * 9) * .12; set(a, 'thL', 1.75 + w); set(a, 'shL', -1.95); set(a, 'thR', 1.55 - w); set(a, 'shR', -1.7); set(a, 'spine', -.42); set(a, 'chest', -.4, w); set(a, 'neck', -.3); set(a, 'head', -.3); arms(a, 1.05 + w, .9 - w, 1.5, 1.6, .3, .3); a[N] = -.5; },
  idle(a, t) { a.fill(0); const b = Math.sin(t * 1.7); set(a, 'chest', .02 + b * .015, .05); set(a, 'neck', 0, .06); set(a, 'head', .05, .16 * Math.sin(t * .5)); arms(a, .05 + b * .02, .5, .16, 1.55, .05, .05); set(a, 'thL', .05, 0, -.05); set(a, 'thR', -.02, 0, .06); set(a, 'shL', -.08); a[N] = -.004; },
  cheer(a, t) { a.fill(0); const b = Math.abs(Math.sin(t * 5)); arms(a, 2.6, 2.7 + b * .2, .4, .3, .3, .3); set(a, 'thL', .2 * b); set(a, 'shL', -.4 * b); set(a, 'thR', .2 * b); set(a, 'shR', -.4 * b); set(a, 'chest', .1); set(a, 'head', .15); a[N] = b * .05; }
};
export function applyPose(r, a, roll = 0) {
  for (const n of NAMES) { const i = I[n]; r.bones[n].rotation.set(a[i], a[i + 1], a[i + 2]); }
  r.bones.hips.position.y = (r.hipY ?? .94) * (1 + a[N] / .94); r.bones.hips.rotation.x += a[N + 1]; r.bones.hips.rotation.z += roll;
}
// Rolls a tucked body over the ground. spin: radians still to go, side: how far the roll leans to one side.
// Whichever joint hangs lowest touches the road, so the body never sinks into it.
const PAD = { head: .15, neck: .1, chest: .14, spine: .13, hips: .14, ftL: .08, ftR: .08, toL: .03, toR: .03 }, axis = new THREE.Vector3(), turn = new THREE.Quaternion(), at = new THREE.Vector3();
export function rollBody(r, spin, side, floor) {
  const h = r.bones.hips; h.quaternion.premultiply(turn.setFromAxisAngle(axis.set(1, 0, side).normalize(), spin)); r.root.updateMatrixWorld(true);
  let low = 9; for (const n in r.bones) low = Math.min(low, at.setFromMatrixPosition(r.bones[n].matrixWorld).y - (PAD[n] ?? .06)); h.position.y += (floor - low) * floor01(r.pose);
}
// 1 while tucked, easing to 0 as the runner stands up again
const floor01 = a => Math.min(1, Math.max(0, -a[N] / .3));
export const rollStep = (spin, dt) => Math.max(0, spin - dt * (6.5 + spin * .5));
export const mixPose = (a, b, k) => { for (let i = 0; i < a.length; i++) a[i] += (b[i] - a[i]) * k; };
export const jointOf = n => I[n], LEAN = N + 1;
export const newPose = () => new Float32Array(N + 2);

/* ---------- bystanders: one static mesh each, low resolution ---------- */
const cache = {};
export function bystander(o) {
  const key = JSON.stringify(o); if (cache[key]) return cache[key];
  const { hijab, peci, shirt = 0x3b6ea5, pants = 0x2b2b30, veil = 0xe9ddc8, arm = 'down', sit = 0, helm, c = .034 } = o, y0 = sit ? -.32 : 0, skin = 0xb87750;
  const kn = sit ? [.17, .62, -.34] : [.1, .48, -.01], ft = sit ? [.17, .24, -.2] : [.1, .05, .02], hip = [.09, .92 + y0, .01], sh = [.19, 1.41 + y0, 0];
  const el = { down: [.27, 1.14, .02], front: [.24, 1.16, -.1], up: [.34, 1.56, -.04] }[arm].slice(), wr = { down: [.27, .9, -.05], front: [.13, 1.12, -.33], up: [.3, 1.82, -.1] }[arm].slice(); el[1] += y0; wr[1] += y0;
  const out = { pos: [], nor: [], col: [], idx: [] }, k = new THREE.Color();
  const add = (f, mn, mx, col, cc = c) => { const m = nets(f, mn, mx, cc), b = out.pos.length / 3; for (const v of m.pos) out.pos.push(v); for (const v of m.nor) out.nor.push(v); for (let i = 0; i < m.pos.length; i += 3) { k.set(typeof col === 'function' ? col(m.pos[i], m.pos[i + 1], m.pos[i + 2]) : col); out.col.push(k.r, k.g, k.b); } for (const i of m.idx) out.idx.push(i + b); };
  const Y = 1.655 + y0, long = hijab && !sit;
  add(both((x, y, z) => smin(cap(x, y, z, hip, kn, .1, .072), smin(cap(x, y, z, kn, ft, .07, .052), ell(x, y, z, [ft[0], ft[1] - .01, ft[2] - .06], [.05, .05, .13]), .04), .05)), [-.32, -.05, -.5], [.32, 1.08, .25], (x, y) => y < ft[1] + .035 ? 0x4a2f20 : pants);
  add(both((x, y, z) => { let d = cap(x, y, z / .7, [.02, .95 + y0, .01], [.04, 1.33 + y0, .01], .15, .14); d = smin(d, cap(x, y, z, [.03, 1.4 + y0, 0], [.16, 1.4 + y0, 0], .075, .07), .07); if (long) d = smin(d, cap(x, y, z / .8, [0, .35, 0], [0, 1, 0], .23, .15), .08); return smin(d, smin(cap(x, y, z, sh, el, .066, .055), cap(x, y, z, el, wr, .052, .04), .03), .05); }),
    [-.48, long ? .22 : .7 + y0, -.42], [.48, 1.95 + y0, .3], shirt);
  add(both((x, y, z) => ell(x, y, z, [wr[0], wr[1] - .02, wr[2] - .02], [.04, .055, .045])), [-.4, wr[1] - .12, wr[2] - .12], [.4, wr[1] + .1, wr[2] + .1], skin);
  add((x, y, z) => smin(ell(x, y, z, [0, Y, 0], [.08, .115, .096]), cap(x, y, z, [0, 1.42 + y0, .01], [0, Y - .06, 0], .058, .052), .03), [-.14, 1.36 + y0, -.17], [.14, Y + .18, .16], (x, y, z) => z < -.06 && Math.hypot(Math.abs(x) - .033, (y - Y) * 1.3) < .015 ? 0x15100c : skin, Math.max(.02, c * .55));
  if (helm) add((x, y, z) => Math.max(ell(x, y, z, [0, Y + .015, .005], [.135, .145, .15]), -ell(x, y, z, [0, Y - .02, -.17], [.1, .07, .1])), [-.2, Y - .18, -.2], [.2, Y + .2, .2], helm);
  else if (hijab) add((x, y, z) => { let d = smin(ell(x, y, z, [0, Y, .016], [.1, .13, .115]), ell(x, y, z, [0, 1.39 + y0, .02], [.21, .14, .15]), .12); return Math.max(d, -ell(x, y, z, [0, Y - .005, -.12], [.064, .09, .09])); }, [-.27, 1.2 + y0, -.2], [.27, Y + .18, .22], veil);
  else add((x, y, z) => peci ? Math.max(ell(x, y, z, [0, Y + .07, .005], [.1, .2, .112]), Math.abs(y - Y - .095) - .048) : Math.max(ell(x, y, z, [0, Y + .015, .012], [.09, .115, .108]), (Y + .035 - y) * .7 - (z + .03) * .75), [-.15, Y - .1, -.16], [.15, Y + .19, .18], peci ? 0x15161a : 0x1a1412, Math.max(.022, c * .6));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(out.nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(out.col, 3)); g.setIndex(out.idx);
  return cache[key] = g;
}
