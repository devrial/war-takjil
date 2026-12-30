import * as THREE from 'three';
import { LITE, MAT, TILE, rng, signUV, lerp } from './gfx.js';
import { bystander } from './people.js';
import { vehicle, motor, truck } from './vehicles.js';
import { folk } from './warga.js';

export const CH = 40; // chunk length in metres
const V = THREE.Vector3, PI = Math.PI;

/* Kit gathers coloured geometry per material and merges it, so a 40 m street side costs about ten draw calls. */
let LO = false, FOLK_C = .042;
export const setFolk = c => { FOLK_C = c; }; // low-detail build, used for distant chunks, shadows and reflections
export const lowDetail = f => { LO = true; try { return f(); } finally { LO = false; } };
export class Kit {
  constructor() { this.p = {}; this.m = new THREE.Matrix4(); this.st = []; }
  at(x, y, z, ry, fn) { this.st.push(this.m.clone()); this.m.multiply(new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z)); fn(); this.m = this.st.pop(); return this; }
  geo(mat, g, color = 0xffffff, x = 0, y = 0, z = 0, { rx = 0, ry = 0, rz = 0, s = 1, uv = 1, sh = 0 } = {}) {
    const b = this.p[mat] ??= { pos: [], nor: [], uv: [], col: [], idx: [] }, sc = Array.isArray(s) ? new V(...s) : new V(s, s, s);
    const M = new THREE.Matrix4().compose(new V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), sc).premultiply(this.m), NM = new THREE.Matrix3().getNormalMatrix(M);
    const P = g.attributes.position, No = g.attributes.normal, T = g.attributes.uv, C = g.attributes.color, base = b.pos.length / 3, v = new V(), c = new THREE.Color(color), us = Array.isArray(uv) ? uv : [uv, uv];
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(M); b.pos.push(v.x, v.y, v.z); const ao = (v.y < .06 && !sh) ? .66 : 1; v.fromBufferAttribute(No, i).applyMatrix3(NM).normalize(); b.nor.push(v.x, v.y, v.z);
      b.uv.push(T ? T.getX(i) * us[0] : 0, T ? T.getY(i) * us[1] : 0); C ? b.col.push(C.getX(i) * ao, C.getY(i) * ao, C.getZ(i) * ao) : b.col.push(c.r * ao, c.g * ao, c.b * ao);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) b.idx.push(g.index.getX(i) + base); else for (let i = 0; i < P.count; i++) b.idx.push(i + base);
    return this;
  }
  // y is the bottom face; UVs follow real size so textures keep one scale everywhere
  box(mat, w, h, d, x, y, z, color, o = {}) {
    const g = new THREE.BoxGeometry(w, h, d), t = o.tile ?? TILE[mat] ?? 1, [tu, tv] = Array.isArray(t) ? t : [t, t], u = g.attributes.uv, dim = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let i = 0; i < 24; i++) { const q = dim[i >> 2]; u.setXY(i, u.getX(i) * q[0] / tu, u.getY(i) * q[1] / tv); } return this.geo(mat, g, color, x, y + h / 2, z, o);
  }
  cyl(mat, r1, r2, h, x, y, z, color, o = {}) { return this.geo(mat, new THREE.CylinderGeometry(r1, r2, h, LO ? Math.min(o.n ?? 6, r1 > .6 ? 12 : 5) : LITE ? Math.min(o.n ?? 8, r1 > .6 ? 14 : 8) : o.n ?? 12, 1, o.open ?? false), color, x, y + h / 2, z, o); }
  ball(mat, r, x, y, z, color, o = {}) { return this.geo(mat, new THREE.SphereGeometry(r, LO ? 5 : LITE ? Math.min(o.n ?? 7, r > .3 ? 12 : 7) : o.n ?? 10, LO ? 3 : LITE ? Math.min(o.m ?? 5, r > .3 ? 8 : 5) : o.m ?? 7), color, x, y, z, o); }
  sign(i, w, h, x, y, z, ry = 0, color = 0xffffff) {
    const g = new THREE.PlaneGeometry(w, h), [a, b, c, d] = signUV(i), u = g.attributes.uv; for (let k = 0; k < 4; k++) u.setXY(k, a + u.getX(k) * c, b + u.getY(k) * d); return this.geo('sign', g, color, x, y, z, { ry, sh: 1 });
  }
  wire(a, b, sag, r = .012, color = 0x15130f, n = 9) {
    if (LO) return this;
    const pts = []; for (let i = 0; i <= n; i++) { const t = i / n; pts.push(new V(lerp(a[0], b[0], t), lerp(a[1], b[1], t) - sag * 4 * t * (1 - t), lerp(a[2], b[2], t))); }
    return this.geo('plain', new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, r, 3), color);
  }
  person(x, z, ry, o, y = 0) {
    const f = folk(o, x * 3.1 + z * 7.7 + this.m.elements[14] + this.m.elements[12], LO ? 3 : LITE ? 2 : FOLK_C > .05 && !(o.c < .03) ? 1 : 0); if (!f) return this.geo('plain', bystander(LO ? { ...o, c: LITE ? .15 : .1 } : { c: FOLK_C, ...o }), 0xffffff, x, y, z, { ry, sh: 1 });
    for (const [mat, g, c] of f) this.geo(mat, g, c, x, y - (o.sit ? .34 : 0), z, { ry, sh: 1 }); return this;
  }
  build(noShadow = '') {
    const G = new THREE.Group();
    for (const k in this.p) {
      const b = this.p[k], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3)); g.setIndex(b.idx); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, MAT[k]); m.castShadow = !/glow|clear|mark|paving/.test(k) && !noShadow.includes(k); m.receiveShadow = k !== 'glow'; if (k === 'clear') m.renderOrder = 3; G.add(m);
    }
    return G;
  }
}

// Both sides of a street chunk as one mesh per material: half the draw calls of two separate sides. b is turned around to face a.
export function mergeSides(a, b) {
  const G = new THREE.Group(), by = new Map();
  for (const [src, turn] of [[a, 0], [b, 1]]) for (const m of src.children) { const k = m.material.uuid + m.castShadow; (by.get(k) ?? by.set(k, []).get(k)).push([m, turn]); }
  for (const list of by.values()) {
    const g = new THREE.BufferGeometry(), idx = []; let base = 0;
    for (const n of ['position', 'normal', 'uv', 'color']) {
      const out = new Float32Array(list.reduce((t, [m]) => t + m.geometry.attributes[n].array.length, 0)); let o = 0;
      for (const [m, turn] of list) { const s = m.geometry.attributes[n].array; out.set(s, o); if (turn && (n === 'position' || n === 'normal')) for (let i = o; i < o + s.length; i += 3) { out[i] = -out[i]; out[i + 2] = -out[i + 2] - (n === 'position' ? CH : 0); } o += s.length; }
      g.setAttribute(n, new THREE.BufferAttribute(out, n === 'uv' ? 2 : 3));
    }
    for (const [m] of list) { for (const v of m.geometry.index.array) idx.push(v + base); base += m.geometry.attributes.position.count; }
    g.setIndex(idx); g.computeBoundingSphere(); const s = list[0][0], m = new THREE.Mesh(g, s.material); m.castShadow = s.castShadow; m.receiveShadow = s.receiveShadow; m.renderOrder = s.renderOrder; G.add(m);
  }
  return G;
}

/* ---------- takjil ---------- */
const lathe = (pts, n = 20) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), n);
const bowl = (k, col) => k.geo('gloss', lathe([[.001, 0], [.13, 0], [.14, .03], [.24, .12], [.29, .24], [.305, .25], [.29, .26], [.2, .1], [.001, .06]]), col, 0, -.18, 0);
const plate = (k, col) => k.geo('gloss', lathe([[.001, 0], [.2, 0], [.3, .05], [.31, .06], [.2, .03], [.001, .02]], 24), col, 0, -.16, 0);
const cup = (k, h = .5) => { k.geo('clear', lathe([[.001, 0], [.15, 0], [.215, h], [.225, h + .01], [.205, h], [.14, .02]]), 0xffffff, 0, -.27, 0); };
const fillCup = (k, y0, y1, c) => { const r = y => lerp(.145, .205, y / .5); k.cyl('gloss', r(y1), r(y0), y1 - y0, 0, -.27 + y0, 0, c, { n: 18, sh: 1 }); };
const straw = (k, c) => k.cyl('gloss', .016, .016, .55, .07, -.12, 0, c, { rz: -.22, n: 7 });
const scatter = (n, r, s, f) => { const R = rng(s); for (let i = 0; i < n; i++) { const a = R() * 6.283, d = Math.sqrt(R()) * r; f(Math.cos(a) * d, Math.sin(a) * d, R, i); } };
const G = {
  kolak(k) {
    bowl(k, 0xf5efe2); k.cyl('gloss', .265, .2, .1, 0, -.02, 0, 0x8a4a1c, { n: 22, sh: 1 });
    scatter(9, .19, 3, (x, z, R) => k.cyl('gloss', .062, .062, .035, x, .075, z, 0xf2c84b, { rx: R() - .5, rz: R() - .5, n: 12 })); scatter(6, .19, 9, (x, z, R) => k.box('gloss', .085, .07, .085, x, .06, z, 0xe2751f, { ry: R() * 3, rx: .4 })); k.geo('gloss', new THREE.TorusGeometry(.12, .012, 5, 24, 4), 0xfff6e4, 0, .087, 0, { rx: PI / 2 });
  },
  esbuah(k) {
    cup(k); fillCup(k, .02, .2, 0xe0184c); fillCup(k, .2, .42, 0xff7f9d); scatter(7, .14, 4, (x, z, R) => k.ball('gloss', .055, x, .16 + R() * .03, z, [0xd81f3f, 0x7bc043, 0xffc62e, 0xffffff][R() * 4 | 0], { n: 9 }));
    scatter(4, .1, 8, (x, z, R) => k.box('clear', .1, .09, .1, x, .16, z, 0xffffff, { ry: R() * 3, rx: R() })); straw(k, 0x1f9e55); k.ball('gloss', .05, -.04, .25, .05, 0xc4122f);
  },
  kurma(k) {
    k.geo('gloss', lathe([[.001, 0], [.2, 0], [.3, .05], [.31, .06], [.2, .03], [.001, .02]], 24), 0xd9a441, 0, -.16, 0);
    scatter(22, .2, 6, (x, z, R, i) => k.ball('gloss', .062, x, -.1 + Math.max(0, .2 - Math.hypot(x, z)) * .95 * R() + (i > 14 ? .06 : 0), z, [0x4a1d0c, 0x642a10, 0x3a1408][i % 3], { s: [1.55, .85, .85], ry: R() * 3.1, rz: R() * .7 - .3 }));
  },
  gorengan(k) {
    k.cyl('wood', .27, .2, .13, 0, -.2, 0, 0xc99a55, { n: 18 }); k.cyl('plain', .3, .24, .06, 0, -.1, 0, 0xf4ecd8, { n: 7 });
    scatter(9, .17, 2, (x, z, R, i) => k.geo('plain', new THREE.IcosahedronGeometry(.095, 1), [0xd98a26, 0xc06e18, 0xe8a63c][i % 3], x, -.01 + R() * .11, z, { s: [1.3, .62, 1], ry: R() * 3, rx: R() * .7 })); k.cyl('gloss', .018, .008, .17, .1, .1, .05, 0x2f8f2f, { rz: 1.1, n: 7 }); k.cyl('gloss', .018, .008, .17, -.08, .11, -.03, 0xc21f1a, { rz: -1, ry: .7, n: 7 });
  },
  cendol(k) {
    cup(k); fillCup(k, .02, .13, 0x4d2109); fillCup(k, .13, .42, 0xf3ead2); const R = rng(12); for (let i = 0; i < 26; i++) { const a = R() * 6.28, y = -.12 + R() * .24; k.geo('gloss', new THREE.CapsuleGeometry(.014, .06, 3, 6), 0x3f9b34, Math.cos(a) * .178, y, Math.sin(a) * .178, { rz: R() * 3, ry: -a }); }
    scatter(8, .13, 5, (x, z, R2) => k.geo('gloss', new THREE.CapsuleGeometry(.017, .07, 3, 6), 0x4fae3f, x, .16, z, { rz: PI / 2, ry: R2() * 3 })); straw(k, 0xf2b01e);
  },
  klepon(k) {
    k.geo('gloss', new THREE.CylinderGeometry(.31, .31, .02, 26), 0x2c6b2a, 0, -.15, 0); [[-.12, -.1], [.12, -.1], [0, .11], [-.2, .09], [.2, .1]].forEach(([x, z]) => k.ball('plain', .1, x, -.045, z, 0x5fb233, { n: 14, m: 10 })); k.ball('plain', .1, 0, .1, .0, 0x5fb233, { n: 14, m: 10 });
    const R = rng(3); for (let i = 0; i < 60; i++) { const a = R() * 6.28, e = R() * 1.4, c = [[-.12, -.1, -.045], [.12, -.1, -.045], [0, .11, -.045], [0, 0, .1]][i % 4]; k.box('plain', .035, .008, .01, c[0] + Math.cos(a) * Math.cos(e) * .1, c[2] + Math.sin(e) * .1, c[1] + Math.sin(a) * Math.cos(e) * .1, 0xffffff, { ry: R() * 3, rz: R() }); }
  },
  kelapa(k) {
    k.geo('gloss', lathe([[.001, -.3], [.13, -.28], [.25, -.12], [.275, .04], [.21, .18], [.14, .2]], 22), 0x4f9a35); k.cyl('plain', .15, .16, .02, 0, .19, 0, 0xf7f2e2, { n: 18 }); k.cyl('gloss', .105, .105, .012, 0, .208, 0, 0xcfdccd, { n: 18 }); k.cyl('plain', .14, .15, .03, -.19, .22, 0, 0x5da83f, { rz: .9, n: 16 }); straw(k, 0xe03131);
  },
  lapis(k) { k.box('gloss', .52, .02, .4, 0, -.18, 0, 0x2c6b2a); const c = [0xe8437a, 0xfff2f2, 0x4caf50, 0xfff2f2, 0xe8437a, 0xfff2f2, 0x4caf50]; for (const [x, z, r] of [[-.11, .02, .2], [.13, -.03, -.25]]) c.forEach((q, i) => k.box('gloss', .19, .044, .28, x, -.16 + i * .045, z, q, { ry: r })); },
  sandal(k) { for (const [x, r] of [[-.12, .15], [.13, -.12]]) k.at(x, 0, 0, r, () => { k.geo('plain', new THREE.CapsuleGeometry(.09, .3, 4, 14), 0x1f6fd0, 0, -.1, 0, { rx: PI / 2, s: [1, 1, .3] }); k.geo('plain', new THREE.CapsuleGeometry(.082, .3, 4, 14), 0xf4f4f0, 0, -.075, 0, { rx: PI / 2, s: [1, 1, .28] }); for (const s of [-1, 1]) k.cyl('gloss', .017, .017, .22, s * .045, -.09, -.06, 0x1f6fd0, { rx: .95, rz: s * .5, n: 7 }); }); },
  petasan(k) { for (let i = 0; i < 7; i++) { const a = i / 6 * 6.283, r = i === 6 ? 0 : .105; k.cyl('gloss', .05, .05, .36, Math.cos(a) * r, -.2, Math.sin(a) * r, 0xd01217, { n: 12 }); k.cyl('gloss', .052, .052, .05, Math.cos(a) * r, -.05, Math.sin(a) * r, 0xffcf33, { n: 12 }); } k.geo('plain', new THREE.TorusGeometry(.155, .014, 6, 20), 0x2a2a2a, 0, .02, 0, { rx: PI / 2 }); k.cyl('plain', .01, .01, .2, .03, .15, 0, 0xe9e0cc, { rz: -.4, n: 5 }); k.ball('glow', .035, .075, .345, 0, 0xffa030); },
  kaus(k) { for (const [x, r, c] of [[-.1, .2, 0xdedbd2], [.12, -.35, 0xcfcac0]]) k.at(x, 0, 0, r, () => { k.geo('fabric', new THREE.CapsuleGeometry(.075, .24, 4, 12), c, 0, .06, 0); k.geo('fabric', new THREE.CapsuleGeometry(.07, .16, 4, 12), c, 0, -.12, -.09, { rx: PI / 2 }); k.cyl('fabric', .082, .082, .05, 0, .16, 0, 0x26406e, { n: 14 }); k.ball('fabric', .06, 0, -.125, -.18, 0x6d6759); }); },
  // sahur
  nasi(k) { k.cyl('plain', .1, .3, .3, 0, -.2, 0, 0xb98a55, { n: 4, ry: .78, sh: 1 }); k.box('plain', .3, .05, .16, 0, .085, 0, 0xa67844, { ry: .78 }); for (const r of [0, PI / 2]) k.geo('plain', new THREE.TorusGeometry(.2, .012, 5, 4), 0xd2342a, 0, -.05, 0, { rx: PI / 2, ry: 0, rz: r }); },
  telur(k) { plate(k, 0xf4f1ea); k.cyl('plain', .235, .25, .05, 0, -.1, 0, 0xf0bd3a, { n: 9 }); k.cyl('plain', .19, .22, .045, .03, -.05, .02, 0xe5a628, { n: 8 }); scatter(16, .19, 5, (x, z, R, i) => k.box('plain', .045, .012, .03, x, -.003, z, [0x3f8f35, 0xc7741a, 0xc22a1c][i % 3], { ry: R() * 3 })); },
  tempe(k) { plate(k, 0x7fa7b8); scatter(20, .2, 8, (x, z, R, i) => k.box('plain', .1, .075, .07, x, -.12 + R() * .12 + (i > 13 ? .06 : 0), z, [0x8a4b1c, 0xa9682c, 0x6f3813][i % 3], { ry: R() * 3, rx: R() - .5 })); scatter(6, .16, 2, (x, z, R) => k.box('gloss', .1, .02, .025, x, .1, z, 0xd2281c, { ry: R() * 3 })); },
  ayam(k) { plate(k, 0xf4f1ea); for (const [x, z, r] of [[-.08, .04, .5], [.1, -.05, -2.4]]) k.at(x, 0, z, r, () => { k.ball('plain', .13, -.03, -.03, 0, 0xb5651d, { s: [1.25, .85, .95], n: 11, m: 8 }); k.ball('plain', .075, .12, -.04, 0, 0xc77a2a, { s: [1.4, .8, .8] }); k.cyl('plain', .02, .024, .16, .24, -.11, 0, 0xf3ead6, { rz: PI / 2 - .1, n: 7 }); k.ball('plain', .034, .32, -.03, 0, 0xf3ead6); }); k.box('gloss', .2, .02, .12, .1, -.12, .17, 0x4c9a2a, { ry: .4 }); },
  sop(k) { bowl(k, 0xf5efe2); k.cyl('gloss', .265, .2, .1, 0, -.02, 0, 0xe0b45a, { n: 22, sh: 1 }); scatter(9, .2, 3, (x, z, R) => k.cyl('gloss', .05, .05, .03, x, .075, z, 0xf0741e, { rx: R() - .5, n: 9 })); scatter(7, .19, 11, (x, z, R) => k.box('gloss', .09, .03, .05, x, .085, z, 0x4fa83c, { ry: R() * 3 })); scatter(4, .15, 6, (x, z, R) => k.box('gloss', .08, .06, .08, x, .07, z, 0xf2e3b4, { ry: R() * 3 })); },
  teh(k) { k.cyl('gloss', .185, .15, .4, 0, -.24, 0, 0x9a3a06, { n: 20 }); k.cyl('chrome', .192, .19, .03, 0, .15, 0, 0xe6ecee, { n: 20 }); k.cyl('chrome', .16, .16, .03, 0, -.26, 0, 0xe6ecee, { n: 20 }); k.geo('chrome', new THREE.TorusGeometry(.1, .024, 7, 16, PI), 0xe6ecee, .17, -.03, 0, { rz: -PI / 2 }); k.cyl('chrome', .012, .012, .4, .05, .02, .02, 0xc9ccce, { rz: -.3, n: 6 }); },
  air(k) { k.cyl('clear', .13, .13, .4, 0, -.27, 0, 0x9fd8ff, { n: 16 }); k.cyl('gloss', .115, .115, .33, 0, -.26, 0, 0x66b7e8, { n: 14 }); k.cyl('gloss', .134, .134, .13, 0, -.12, 0, 0x1f5fb0, { n: 16 }); k.cyl('clear', .055, .13, .1, 0, .13, 0, 0x9fd8ff, { n: 14 }); k.cyl('gloss', .06, .06, .07, 0, .22, 0, 0x1f5fb0, { n: 12 }); },
  bantal(k) { k.ball('fabric', .3, 0, -.02, 0, 0xf4f4f0, { s: [1.15, .48, .82], n: 16, m: 10 }); for (let i = -2; i < 3; i++) k.ball('fabric', .3, i * .12, -.02, 0, 0x4a78b8, { s: [.07, .485 * Math.sqrt(1 - (i * .12 / .345) ** 2), .825 * Math.sqrt(1 - (i * .12 / .345) ** 2)], n: 12, m: 10 }); },
};
export const ITEMS = [
  { id: 'kolak', price: 8, name: 'Kolak pisang' }, { id: 'esbuah', price: 10, name: 'Es buah' }, { id: 'kurma', price: 12, name: 'Kurma' }, { id: 'gorengan', price: 5, name: 'Gorengan' }, { id: 'cendol', price: 8, name: 'Es cendol' }, { id: 'klepon', price: 6, name: 'Klepon' }, { id: 'kelapa', price: 15, name: 'Es kelapa' }, { id: 'lapis', price: 7, name: 'Kue lapis' },
  { id: 'sandal', name: 'Sandal jepit', trap: 1 }, { id: 'petasan', name: 'Petasan', trap: 1 }, { id: 'kaus', name: 'Kaus kaki bekas', trap: 1 },
  { id: 'nasi', price: 12, name: 'Nasi bungkus' }, { id: 'telur', price: 5, name: 'Telur dadar' }, { id: 'tempe', price: 4, name: 'Tempe orek' }, { id: 'ayam', price: 15, name: 'Ayam goreng' }, { id: 'sop', price: 8, name: 'Sayur sop' }, { id: 'teh', price: 4, name: 'Teh manis' }, { id: 'air', price: 3, name: 'Air mineral' }, { id: 'bantal', name: 'Bantal', trap: 1 }];
export const buildItem = id => { const k = new Kit(); G[id](k); return k.build('gloss plain wood fabric'); };

/* ---------- street furniture ---------- */
const SHIRTS = [0x2f6f8f, 0xb5472c, 0xd9a13b, 0x5b7f3a, 0x7a3b52, 0xe9e2d0, 0x314a6e, 0x8c8c86], VEILS = [0xe9ddc8, 0x9c5b6b, 0x3f6b66, 0x20242c, 0xc9a26a];
const FOLK = Array.from({ length: 9 }, (_, i) => i & 1 ? { hijab: true, shirt: SHIRTS[i * 3 % 8], veil: VEILS[i % 5] } : { peci: i % 4 === 0, shirt: SHIRTS[i * 5 % 8] });
const someone = (R, arm) => ({ ...FOLK[R() * 9 | 0], arm });
// a bent, tapering limb in bark; p: [x, y, z, radius] from root to tip
function limb(k, p, color) {
  const n = LO ? 4 : LITE ? 6 : 10, m = LO ? p.length : (p.length - 1) * (LITE ? 1 : 3) + 1, C = new THREE.CatmullRomCurve3(p.map(q => new V(q[0], q[1], q[2]))), pos = [], uv = [], idx = [], X = new V(1, 0, 0), a = new V(), b = new V(), t = new V(), c = new V(); let len = 0; const L = C.getLength();
  for (let i = 0; i < m; i++) {
    const u = i / (m - 1), f = u * (p.length - 1), g = Math.min(p.length - 2, Math.floor(f)), r = lerp(p[g][3], p[g + 1][3], f - g); C.getPoint(u, c); C.getTangent(u, t); b.crossVectors(X, t).normalize(); a.crossVectors(t, b); len = u * Math.min(1, L / 2.4);
    for (let j = 0; j <= n; j++) { const w = j / n * PI * 2, q = r * (LO ? 1 : 1 + .1 * Math.sin(w * 3 + u * 4)); pos.push(c.x + (a.x * Math.cos(w) + b.x * Math.sin(w)) * q, c.y + (a.y * Math.cos(w) + b.y * Math.sin(w)) * q, c.z + (a.z * Math.cos(w) + b.z * Math.sin(w)) * q); uv.push(.505 + .49 * Math.abs(1 - 2 * j / n), .005 + .49 * len); }
  }
  for (let i = 0; i < m - 1; i++) for (let j = 0; j < n; j++) { const o = i * (n + 1) + j, q = o + n + 1; idx.push(o, o + 1, q, o + 1, q + 1, q); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return k.geo('leaf', g, color, 0, 0, 0, { sh: 1 });
}
// wide: crown width; the trees in town are kept narrow so they do not cover the billboards
function tree(k, x, z, h, R, D, tint = 0xffffff, wide = 1) {
  const lean = (R() - .5) * .5, fork = h * .42, bark = 0xb9a88f, lobes = [[x + lean, h * .9, z, h * .2]], n = LO ? 3 : 5, a0 = R() * 6.28;
  for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.28 + (R() - .5) * .5, d = h * (.17 + R() * .07) * wide; lobes.push([x + lean + Math.cos(a) * d, h * (.66 + R() * .16), z + Math.sin(a) * d, h * (.15 + R() * .04) * (.5 + wide * .5)]); }
  limb(k, [[x, 0, z, h * .05], [x + lean * .1, h * .05, z, h * .031], [x + lean * .5, h * .24, z, h * .026], [x + lean * .9, fork, z, h * .024]], bark);
  for (const [i, l] of lobes.entries()) if (!LO || i < 3) limb(k, [[x + lean * .9, fork - h * .02, z, h * .019], [lerp(x + lean * .9, l[0], .55), lerp(fork, l[1], .42), lerp(z, l[2], .55), h * .012], [l[0], l[1], l[2], h * .005]], bark);
  const cards = (LO ? 16 : 60 * D) | 0, col = new THREE.Color(), up = new V(), side = new V(), out = new V(), d = new V(), M = new THREE.Matrix4(), E = new THREE.Euler();
  for (let i = 0; i < cards; i++) {
    const l = lobes[i % lobes.length], a = R() * 6.28, e = R() * 1.75 - .75, q = Math.sqrt(Math.max(0, 1 - e * e)), deep = !LO && i % 5 === 4; d.set(Math.cos(a) * q, e, Math.sin(a) * q); const s = l[3] * (LO ? 2.2 : D < 1 ? 1.7 : 1.45) * (.85 + R() * .3), r = l[3] * (deep ? .1 : .42);
    up.copy(d).add(out.set(R() - .5, R() * .5 - .35, R() - .5)).normalize(); side.set(R() - .5, R() - .5, R() - .5).cross(up).normalize(); out.crossVectors(side, up); E.setFromRotationMatrix(M.makeBasis(side, up, out));
    const g = new THREE.PlaneGeometry(1, 1).translate(0, .42, 0), u = g.attributes.uv, w = R() < .5 ? 0 : .5, f = R() < .5; for (let j = 0; j < 4; j++) u.setXY(j, (f ? 1 - u.getX(j) : u.getX(j)) * .496 + .002, u.getY(j) * .496 + .002 + w);
    col.set(tint).multiplyScalar(deep ? .42 : lerp(.62, 1.2, clamp01((d.y + .75) * .45 + (l[1] / h - .66) * 1.1)) * (.86 + R() * .28)); const before = k.p.leaf?.nor.length ?? 0;
    k.geo('leaf', g, col, l[0] + d.x * r, l[1] + d.y * r * .85, l[2] + d.z * r, { rx: E.x, ry: E.y, rz: E.z, s, sh: 1 });
    // round shading: the lobe's own direction, mixed with the direction from the middle of the crown
    d.multiplyScalar(.7).add(out.set(l[0] - x, l[1] - h * .7, l[2] - z).multiplyScalar(2 / h)); d.y += .25; d.normalize(); const N = k.p.leaf.nor; for (let j = before; j < N.length; j += 3) { N[j] = d.x; N[j + 1] = d.y; N[j + 2] = d.z; }
  }
}
const clamp01 = v => Math.min(1, Math.max(0, v));
function palm(k, x, z, h, R) {
  const a = R() * 6.28, bx = Math.cos(a) * h * .07, bz = Math.sin(a) * h * .07; limb(k, [[x, 0, z, .24], [x + bx * .1, h * .06, z + bz * .1, .16], [x + bx * .45, h * .5, z + bz * .45, .125], [x + bx, h, z + bz, .1]], 0xd8c7a8);
  const g = new THREE.PlaneGeometry(3.4, 1.5, LO ? 3 : 7, 2), p = g.attributes.position, u = g.attributes.uv; // folded along the rib, hanging at the tip
  for (let i = 0; i < p.count; i++) { const t = (p.getX(i) + 1.7) / 3.4; u.setXY(i, .505 + u.getX(i) * .49, .5 + u.getY(i) * .5); p.setXYZ(i, t * 3.2 - t * t * .5, Math.sin(t * 2.3) * .75 - t * t * 1.7 - Math.abs(p.getY(i)) * .5, p.getY(i)); } g.computeVertexNormals();
  for (let i = 0; i < 16; i++) k.geo('leaf', g, i > 12 ? 0xc9b06a : i & 1 ? 0xe8efd0 : 0xcfdcb0, x + bx, h, z + bz, { ry: i * 2.4 + R() * .5, rz: i > 12 ? -1.1 - R() * .2 : (R() - .25) * .75, s: .9 + R() * .2, sh: 1 }); for (let i = 0; i < 5; i++) k.ball('plain', .13, x + bx + Math.cos(i * 1.3) * .2, h - .22 - (i & 1) * .1, z + bz + Math.sin(i * 1.3) * .2, i & 1 ? 0x7d8f3c : 0x5f7a2f);
}
function lamp(k, x, z, h, d = -1) { k.cyl('chrome', .05, .085, h, x, 0, z, 0x4a5254, { n: 8 }); k.box('chrome', 1.5, .06, .08, x + d * .7, h - .06, z, 0x4a5254); k.box('chrome', .62, .1, .24, x + d * 1.45, h - .08, z, 0x4a5254); k.box('glow', .52, .03, .18, x + d * 1.45, h - .11, z, 0xffc477); }
function pole(k, x, z, h = 7.4) {
  k.cyl('plaster', .1, .15, h, x, 0, z, 0x9a948a, { n: 8 }); k.box('metal', 1.5, .09, .09, x, h - .5, z, 0x6d6a64); k.box('metal', 1.1, .09, .09, x, h - 1, z, 0x6d6a64); k.box('metal', .4, .55, .3, x - .28, h - 2.2, z, 0x9aa09f); k.geo('plain', new THREE.TorusGeometry(.26, .03, 5, 14), 0x15130f, x + .16, h - 1.5, z, { ry: .3 });
}
function car(k, x, z, ry, color, kind = 0) { vehicle(k, kind === 1 ? 'angkot' : kind === 2 ? 'hatch' : 'mpv', x, z, ry, color, LO); }
function bike(k, x, z, ry, color, rider, who) {
  motor(k, x, z, ry, color, LO); if (rider) k.at(x, 0, z, ry, () => k.person(0, -.27, PI, { sit: 1, arm: 'front', shirt: rider, helm: color, who }, .31));
}
function gerobak(k, x, z, ry, color, sg) {
  k.at(x, 0, z, ry, () => {
    k.box('wood', 1.5, .75, .85, 0, .42, 0, color); k.box('chrome', 1.6, .05, .95, 0, 1.17, 0, 0xc9ccce); k.box('clear', 1.3, .55, .6, 0, 1.22, 0, 0xffffff); for (const a of [-.7, .7]) for (const b of [-.4, .4]) k.box('wood', .05, .95, .05, a, 1.2, b, color);
    k.box('metal', 1.85, .06, 1.2, 0, 2.13, 0, 0xd9d6cc, { rx: .05 }); for (const s of [-1, 1]) { k.geo('plain', new THREE.TorusGeometry(.32, .045, 6, 22), 0x1a1a1c, s * .8, .36, 0, { ry: PI / 2 }); for (let i = 0; i < 4; i++) k.box('chrome', .02, .62, .025, s * .8, .05, 0, 0xaaadb0, { rx: i * PI / 4 }); }
    k.sign(sg, 1.45, .5, 0, .8, .435, 0); k.sign(sg, 1.45, .5, 0, .8, -.435, PI); k.sign(sg, 1.6, .36, 0, 2.0, .62, 0); k.cyl('chrome', .2, .2, .3, .35, 1.2, 0, 0xc0c4c6); scatter(8, .3, 4, (a, b, R) => k.ball('gloss', .07, -.25 + a, 1.3, b * .7, [0xc99a6a, 0xe9d8b8, 0x5fb233][R() * 3 | 0])); k.ball('glow', .055, 0, 1.98, .3, 0xffd08a);
  });
}
function stall(k, z, w, R, D, sg, cols) {
  const x0 = 5.15, x1 = 7.5, mid = (x0 + x1) / 2, th = .86; k.box('wood', 1.0, th, w - .3, x0 + .55, 0, z, 0xa07a50); k.box('fabric', 1.08, .5, w - .22, x0 + .55, th - .47, z, cols[0]); k.box('fabric', 1.1, .025, w - .2, x0 + .55, th + .03, z, 0xf7f0df);
  for (const a of [x0 - .1, x1]) for (const b of [-1, 1]) k.cyl('wood', .035, .04, a === x1 ? 2.9 : 2.5, a, 0, z + b * (w / 2 - .08), 0x7a5a3a, { n: 6 });
  // striped awning, sagging, with a valance
  const ns = 10, g = new THREE.PlaneGeometry(3.1, w / ns, LO ? 1 : 6, 1); { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getX(i) / 3.1 + .5; p.setZ(i, -.16 * Math.sin(t * PI)); } g.computeVertexNormals(); }
  for (let i = 0; i < ns; i++) { const c = cols[i & 1], zz = z - w / 2 + (i + .5) * w / ns; k.geo('fabric', g, c, mid - .25, 2.76, zz, { rx: -PI / 2, ry: -.16, sh: 1 }); k.box('fabric', .015, .28, w / ns, x0 - .52, 2.2 + (i & 1) * .03, zz, c); }
  k.sign(sg, Math.min(2.5, w - .5), .72, x0 - .12, 1.98, z, -PI / 2); k.sign(sg, 1.25, .62, x0 + .2, 1.95, z + w / 2 + .02, 0); k.sign(sg, .92, .5, x0 + .02, .5, z, -PI / 2);
  // goods
  if (LO) for (let i = 0; i < 4; i++) k.box('plain', .8, .16, w * .2, x0 + .55, th + .06, z + (i - 1.5) * w * .23, [0xd7263d, 0xf0a202, 0xf4efe0, 0x4c9a2a][(i + sg) % 4]);
  const rows = LO ? 0 : Math.round((w - .5) / .52), kinds = ['cup', 'heap', 'tray', 'jar'];
  for (let i = 0; i < rows; i++) for (let j = 0; j < 2; j++) {
    const X = x0 + .3 + j * .5, Z = z - (w - .5) / 2 + (i + .5) * .52, y = th + .06, q = kinds[(R() * 4) | 0], hue = [0xd7263d, 0x4c9a2a, 0xf0a202, 0xf4efe0, 0x7a3b12, 0xe8437a, 0xc06e18][R() * 7 | 0];
    if (q === 'cup') for (let a = 0; a < 4; a++) { const cx = X - .1 + (a & 1) * .19, cz = Z - .1 + (a >> 1) * .19; k.cyl('gloss', .068, .052, .17, cx, y, cz, hue, { n: 8 }); k.cyl('gloss', .074, .074, .015, cx, y + .17, cz, 0xf5f5f2, { n: 8 }); }
    else if (q === 'heap') { k.cyl('chrome', .22, .17, .05, X, y, Z, 0xc9ccce, { n: 12 }); const n = 11 * D | 0; scatter(n, .15, R() * 99, (a, b, r) => k.ball('plain', .055, X + a, y + .07 + (.16 - Math.hypot(a, b)) * .65, Z + b, new THREE.Color(hue).multiplyScalar(.8 + r() * .4), { n: 5, m: 3 })); }
    else if (q === 'tray') { k.box('wood', .4, .05, .44, X, y, Z, 0xb98b52); for (let a = 0; a < 6; a++) k.box('gloss', .1, .09, .1, X - .11 + (a % 3) * .11, y + .05, Z - .08 + (a / 3 | 0) * .16, a & 1 ? hue : 0xf4efe0); }
    else { k.cyl('gloss', .13, .13, .26, X, y, Z, hue, { n: 12 }); k.cyl('clear', .16, .16, .36, X, y, Z, 0xffffff, { n: 12 }); k.cyl('plain', .165, .165, .04, X, y + .36, Z, 0xc23b22, { n: 12 }); }
  }
  for (let i = 0; i < 3; i++) { const Z = z + (i - 1) * w * .32; k.cyl('plain', .006, .006, .5, x0 + .1, 1.98, Z, 0x111111, { n: 3 }); k.ball('glow', .062, x0 + .1, 1.95, Z, 0xffc877, { n: 8, m: 6 }); }
  k.person(x0 + 1.6, z + (R() - .5) * w * .4, PI / 2 + (R() - .5) * .6, someone(R, 'front')); if (R() < .85) k.person(x0 - .42, z + (R() - .5) * w * .7, -PI / 2 + (R() - .5) * .9, someone(R, R() < .5 ? 'front' : 'down')); if (R() < .4 * D) k.person(x0 - .35, z + w * .42, -PI / 2 + .5, someone(R, 'down'));
}
function ruko(k, x, z, w, h, R) { // two or three storey shophouse
  const wall = [0xe6d5b5, 0xc9d8d2, 0xe3b79b, 0xd9d3c4, 0xb8c7b0, 0xe8cf8d, 0xcfb0a6][R() * 7 | 0], d = 8, fl = Math.round(h / 3.3); k.box('plaster', d, h, w - .06, x + d / 2, 0, z, wall); k.box('metal', .1, 2.6, w - .7, x - .02, .05, z, [0x5d7f91, 0x8d8a80, 0x3f6a52][R() * 3 | 0]);
  k.box('plaster', .8, .16, w, x - .32, 2.95, z, 0xbdb4a2); k.sign(R() * 16 + 8 | 0, w - .5, 1.05, x - .74, 3.55, z, -PI / 2); k.box('metal', .1, 1.1, w - .45, x - .68, 3.02, z, 0x3c3c3c);
  for (let f = 1; f < fl; f++) {
    const y = f * 3.3 + 1.0; k.box('plaster', .22, .14, w, x - .08, f * 3.3 + .05, z, 0xa9a08f); const n = w > 4.4 ? 3 : 2;
    for (let i = 0; i < n; i++) { const Z = z - w / 2 + (i + .5) * w / n; k.box('glass', .08, 1.35, .95, x - .01, y, Z, 0x3b4a50); if (R() < .45) k.box('glow', .085, 1.3, .9, x - .013, y + .02, Z, new THREE.Color(0xffb766).multiplyScalar(.22)); for (const q of [-.52, 0, .52]) k.box('wood', .1, 1.45, .06, x - .05, y - .05, Z + q, 0x5a4632); k.box('plaster', .3, .08, 1.2, x - .1, y - .12, Z, 0xd0c7b5); k.box('metal', .55, .05, 1.2, x - .24, y + 1.45, Z, 0x8d6a4c, { rz: .35 }); }
    if (R() < .7) { const Z = z + (R() - .5) * w * .5; k.box('plain', .34, .56, .82, x - .2, y - .75, Z, 0xdcdad2); k.cyl('plain', .2, .2, .02, x - .38, y - .48, Z, 0x55585a, { rz: PI / 2, n: 14 }); }
    if (R() < .5) for (let i = 0; i < 4; i++) k.box('fabric', .02, .5 + R() * .3, .34, x - .62, y - .1, z - .8 + i * .42, SHIRTS[R() * 8 | 0], { rz: .05 });
  }
  k.box('plaster', .25, .7, w, x + .1, h, z, wall); k.box('metal', 3, .1, w * .9, x + 3, h + 1.4 + R(), z, 0x9b5f42, { rz: .12 }); if (R() < .7) { k.cyl('gloss', .55, .55, 1.3, x + 1.6, h + .9, z + w * .2, 0xe26a1c, { n: 14 }); k.box('metal', 1.2, .9, 1.2, x + 1.6, h, z + w * .2, 0x55524c); }
  if (R() < .6) { const S = R() * 24 | 0; k.box('metal', .9, .06, .06, x - 1.15, 5.6, z + w * .3, 0x444444); k.sign(S, 1.1, .7, x - 1.25, 5.2, z + w * .3 + .03, 0); k.sign(S, 1.1, .7, x - 1.25, 5.2, z + w * .3 - .03, PI); }
}
const gable = (k, w, d, h, x, y, z, color, ov = .5) => { // ridge along z
  const L = Math.hypot(w / 2 + ov, h), a = Math.atan2(h, w / 2 + ov); for (const s of [-1, 1]) k.box('roof', L, .12, d + ov * 2, x + s * (w / 4 + ov / 2), y + h / 2 - .06, z, color, { rz: -s * a }); k.box('plain', .24, .16, d + ov * 2, x, y + h - .02, z, new THREE.Color(color).multiplyScalar(.7));
  const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h * w / (w + 2 * ov))]); for (const q of [1, -1]) k.geo('plaster', new THREE.ShapeGeometry(s), 0xe9dfc9, x, y, z + q * d / 2, { ry: q > 0 ? 0 : PI, uv: .33 });
};
function house(k, x, z, w, R, D) { // faces the road at -x
  const wall = [0xf0d9a8, 0xa9cfc0, 0xe9b7a0, 0xe8e2d2, 0xb7cbe0, 0xd6d89a][R() * 6 | 0], rf = [0xb4532f, 0x9c4327, 0x7d5140][R() * 3 | 0], d = 7, h = 3.3, X = x + d / 2 + 2; k.box('plaster', d, h, w, X, 0, z, wall); k.box('plaster', d + .1, .5, w + .1, X, 0, z, 0x7a6f60); gable(k, d, w, 2.1, X, h, z, rf);
  k.box('roof', 2.4, .1, w + .6, x + 1.15, h - .38, z, rf, { rz: .24 }); for (const q of [-1, 0, 1]) k.cyl('plaster', .09, .11, 2.75, x + .3, 0, z + q * (w / 2 - .25), 0xf4efe4, { n: 10 }); k.box('plaster', 2.1, .16, w, x + 1.0, 0, z, 0xb9ab95);
  k.box('wood', .1, 2.1, .95, x + 1.96, .16, z, 0x6b4327); for (const q of [-1, 1]) { const Z = z + q * w * .29; k.box('wood', .1, 1.35, 1.35, x + 1.96, 1.0, Z, 0xf3ede0); k.box('glow', .11, 1.12, 1.12, x + 1.95, 1.11, Z, new THREE.Color(0xffb35e).multiplyScalar(.3)); for (const e of [-.3, 0, .3]) k.box('wood', .13, 1.15, .05, x + 1.94, 1.1, Z + e, 0xf3ede0); }
  k.ball('glow', .09, x + 1.0, 2.62, z, 0xffd9a0); // front wall and gate
  for (const q of [-1, 1]) { const L = w / 2 - .9, Z = z + q * (.9 + L / 2 + .35); k.box('plaster', .16, .95, L, x - 1.3, 0, Z, wall); k.box('plaster', .24, .08, L + .06, x - 1.3, .95, Z, 0xcfc4ae); k.box('plaster', .32, 1.45, .32, x - 1.3, 0, z + q * 1.12, 0xe6dcc6); k.ball('glow', .11, x - 1.3, 1.57, z + q * 1.12, 0xffd9a0); }
  for (let i = 0; i < 9 * D; i++) { const px = x - .9 + R() * .6, pz = z + (R() < .5 ? -1 : 1) * (1.3 + R() * (w / 2 - 1.4)); k.cyl('plain', .17, .12, .26, px, 0, pz, [0xa8512f, 0xefece4, 0x2c2c2e][R() * 3 | 0], { n: 10 }); const g = new THREE.PlaneGeometry(.7, .7), u = g.attributes.uv; for (let q = 0; q < 4; q++) u.setXY(q, u.getX(q) * .5, u.getY(q) * .5); for (let q = 0; q < 3; q++) k.geo('leaf', g, 0xffffff, px, .5, pz, { ry: q * 1.05 + R(), rx: -.2 }); }
}
const ground = (k, x, w, color, mat = 'paving', z = -CH / 2, y = 0) => k.box(mat, w, .14, CH, x + w / 2, y, z, color);
const curb = (k, x) => { for (let i = 0; i < 40; i++) k.box('plain', .16, .17, .98, x, 0, -.5 - i, i & 1 ? 0xe9e6dc : 0x25272a); };

/* ---------- street sides, each built for x > 0; z runs 0 to -40 ---------- */
export function sideOffice(seed, D) {
  const k = new Kit(), R = rng(seed * 77 + 3); for (let i = 0; i < 10; i++) { k.box('plaster', .34, .5, 3.6, 4.5, 0, -2 - i * 4, 0xc9c4b8); k.box('plain', .36, .13, 3.62, 4.5, .28, -2 - i * 4, i & 1 ? 0xf2efe6 : 0xc33220); }
  k.box('aspal', 4.2, .02, CH, 6.7, 0, -CH / 2, 0xffffff, { sh: 1 }); const cc = [0xe8e8e4, 0x20242a, 0x9aa0a4, 0x7c1c1c, 0x23405f, 0xb8b2a4];
  for (let z = -2.8 - R() * 1.5; z > -38; z -= 5.4 + R() * 1.6) { const t = R(); t < .22 ? car(k, 6.4, z, 0, [0x2b8cc4, 0x3aa655, 0xd84a2b][R() * 3 | 0], 1) : t < .8 ? car(k, 6.3 + R() * .3, z, 0, cc[R() * 6 | 0], R() < .35 ? 2 : 0) : (bike(k, 5.7, z, 0, cc[R() * 6 | 0], SHIRTS[R() * 2 | 0]), bike(k, 7.2, z + 1, 0, cc[R() * 6 | 0], SHIRTS[2 + R() * 2 | 0])); }
  ground(k, 8.9, 6.5, 0xd2cbbf); curb(k, 8.85); for (let i = 0; i < 4; i++) { const z = -5 - i * 10; k.box('plaster', 1.4, .42, 3.4, 11, .1, z, 0xb7ad9b); tree(k, 11, z, 5.6 + R() * 1.4, R, D, [0xffffff, 0xfff0c8, 0xe9ffd2][R() * 3 | 0], .6); if (i & 1) lamp(k, 9.3, z + 5, 7.6); }
  for (let i = 0; i < 5 * D + 1; i++) k.person(12 + R() * 2.1, -R() * 38, R() * 6.28, someone(R, 'down'), .14);
  if (seed % 3 === 0) { const z = -20; k.box('metal', 2.4, .12, 7, 12, 2.75, z, 0x3f7f86); for (const q of [-3.2, 0, 3.2]) k.cyl('chrome', .06, .06, 2.7, 12.9, .1, z + q, 0x8d9294); k.box('glass', .06, 1.8, 6.4, 13, .6, z, 0x6c8790); k.sign(20, 3.2, .7, 10.75, 3.2, z, -PI / 2); k.sign(20, 1.8, .7, 12, 3.2, z + 3.55, 0); k.box('wood', .5, .1, 5, 12.5, .55, z, 0x8a6a45); for (let i = 0; i < 4; i++) k.person(11.7, z - 2 + i * 1.3, -PI / 2, someone(R, 'down'), .14); }
  if (seed % 3 === 1) k.box('gloss', .14, 3.2, 1.9, 9.5, 1, -30, 0x24282b).sign(seed & 1 ? 25 : 26, 1.85, 1.3, 9.42, 3.4, -30, -PI / 2).sign(seed & 1 ? 25 : 26, 1.6, .8, 9.5, 2.6, -29.9, 0);
  let z = 0; while (z > -CH + 6) { const w = Math.min(CH + z, 15 + R() * 9), h = 26 + R() * 70, x = 15.4 + R() * 3, d = 18, f = 'fac' + (R() * 3 | 0), t = f === 'fac1' ? [30, 40] : [36, 42]; k.box('glass', d - 1, 5, w - 2.6, x + d / 2 + .5, 0, z - w / 2, 0x5b6a70); for (let q = 1; q < w - 1; q += 3.2) k.box('plaster', .5, 5, .5, x + .3, 0, z - q, 0xd9d1c1); k.box('plaster', d + 1, .8, w - 1, x + d / 2, 5, z - w / 2, 0xd9d1c1); k.box(f, d, h, w - 1.6, x + d / 2, 5.8, z - w / 2, 0xffffff, { tile: t }); if (R() < .6) k.box(f, d * .6, h * .22, w * .55, x + d / 2, 5.8 + h, z - w / 2, 0xffffff, { tile: t }); k.box('glow', .08, .2, w - 3, x - .06, 5.3, z - w / 2, 0xffcf8c); z -= w; }
  return k.build();
}
export function sidePasar(seed, D) {
  const k = new Kit(), R = rng(seed * 131 + 17); ground(k, 4.55, 5.2, 0xbfb2a0); curb(k, 4.5); const C = [[0xd63a2a, 0xf6eedc], [0x1f7a5a, 0xf6eedc], [0xe9a21a, 0xf6eedc], [0x1f5f9c, 0xf6eedc], [0xc2255c, 0xf9efdc]];
  let z = -.4; while (z > -CH + 3) { const w = Math.min(3.1 + R() * 1.3, CH + z - .3); if (R() < .13) { gerobak(k, 5.9, z - w / 2, -PI / 2 + .1, [0x2f7d5b, 0xb5452b, 0x2f64a0][R() * 3 | 0], R() * 12 | 0); k.person(7, z - w / 2, PI / 2, someone(R, 'front')); } else stall(k, z - w / 2, w - .15, R, D, R() * 8 | 0, C[R() * 5 | 0]); z -= w; }
  z = 0; while (z > -CH + 2) { let w = 4 + R() * 1.8; if (CH + z - w < 3) w = CH + z; ruko(k, 9.4, z - w / 2, w, [6.6, 9.9, 9.9][R() * 3 | 0], R); z -= w; }
  pole(k, 8.6, -10); pole(k, 8.6, -30); for (let i = 0; i < 5; i++) { k.wire([8.6 - .6 + i * .3, 6.9 - (i & 1) * .5, -10], [8.6 - .6 + i * .3, 6.9 - (i & 1) * .5, -30], .5 + i * .1); k.wire([8 + i * .3, 6.9 - (i & 1) * .5, 0], [8 + i * .3, 6.9 - (i & 1) * .5, -10], .16); k.wire([8 + i * .3, 6.9 - (i & 1) * .5, -30], [8 + i * .3, 6.9 - (i & 1) * .5, -40], .16); }
  return k.build();
}
export function sideKampung(seed, D) {
  const k = new Kit(), R = rng(seed * 57 + 29); ground(k, 4.5, 13, 0xa9977c); k.box('plaster', .5, .16, CH, 4.4, 0, -CH / 2, 0x8f8778); const masjid = seed % 4 === 2;
  if (masjid) {
    const X = 12.5, z = -20; k.box('plaster', 11, 5, 15, X, .1, z, 0xf3efe2); k.box('plaster', 11.6, .5, 15.6, X, 5.1, z, 0x1e7a62); for (let i = 0; i < 5; i++) { const Z = z - 6 + i * 3; k.box('plaster', .4, 3.4, .45, 6.8, .1, Z + 1.5, 0xf8f5ea); k.geo('plaster', new THREE.TorusGeometry(1.12, .2, 8, 18, PI), 0xf8f5ea, 6.8, 2.75, Z, { ry: PI / 2 }); k.box('glow', .1, 2.3, 1.7, 6.96, .3, Z, new THREE.Color(0xffb866).multiplyScalar(.17)); k.geo('glow', new THREE.CircleGeometry(.86, 18, 0, PI), new THREE.Color(0x7fd0b0).multiplyScalar(.13), 6.9, 2.6, Z, { ry: -PI / 2 }); }
    const dome = lathe([[2.9, 0], [3.25, .7], [3.3, 1.5], [2.95, 2.5], [2.1, 3.5], [.9, 4.3], [.25, 4.75], [.001, 5.1]], 32); k.cyl('plaster', 3, 3.1, 1.3, X, 5.5, z, 0xf3efe2, { n: 32 }); k.geo('gloss', dome, 0x1f8f72, X, 6.8, z); k.cyl('chrome', .05, .07, 1.3, X, 11.8, z, 0xe8b84a); k.geo('chrome', new THREE.TorusGeometry(.32, .06, 8, 20, 4.6), 0xe8b84a, X, 13.3, z, { rz: 1.0 });
    for (const q of [-1, 1]) { k.cyl('plaster', .7, .8, 1.0, 7.8, 5.6, z + q * 6.4, 0xf3efe2, { n: 16 }); k.geo('gloss', dome, 0x1f8f72, 7.8, 6.6, z + q * 6.4, { s: .27 }); }
    const mz = -34; k.cyl('plaster', .95, 1.15, 13, 8.2, 0, mz, 0xf3efe2, { n: 12 }); k.cyl('plaster', 1.5, 1.2, .5, 8.2, 13, mz, 0x1e7a62, { n: 12 }); for (let i = 0; i < 8; i++) k.cyl('plaster', .1, .1, 2, 8.2 + Math.cos(i * PI / 4) * .95, 13.5, mz + Math.sin(i * PI / 4) * .95, 0xf3efe2, { n: 6 }); k.cyl('glow', .5, .5, .5, 8.2, 14.6, mz, 0xffc676); k.cyl('plaster', 1.45, 1.45, .3, 8.2, 15.5, mz, 0x1e7a62, { n: 12 }); k.geo('gloss', dome, 0x1f8f72, 8.2, 15.8, mz, { s: .42 }); for (let i = 0; i < 4; i++) k.cyl('chrome', .3, .07, .5, 8.2 + Math.cos(i * PI / 2 + .6) * 1.2, 13.1, mz + Math.sin(i * PI / 2 + .6) * 1.2, 0xb9bdbf, { rz: -Math.cos(i * PI / 2 + .6) * 1.57, rx: Math.sin(i * PI / 2 + .6) * 1.57 }); for (let i = 1; i < 6; i++) k.cyl('plaster', 1.12, 1.16, .16, 8.2, i * 2.3, mz, 0x1e7a62, { n: 12 });
    k.sign(26, 5, 1.2, 5.6, 2.9, -7, -PI / 2 + .35); for (let i = 0; i < 9 * D; i++) k.person(5.3 + R() * 1.2, -10 - R() * 20, -PI / 2 + R() - .5, { ...someone(R, 'down'), peci: true, hijab: R() < .3, shirt: [0xf4f1e8, 0x2f6f8f][R() * 2 | 0] }, .14); palm(k, 6.4, -2.4, 7.5, R);
  } else {
    house(k, 7.2, -7, 9.5, R, D); if (seed % 4 === 1) { // open warung
      k.box('wood', 4, 2.7, 6, 8.2, .1, -18.5, 0xb08a5a); k.box('metal', 5.6, .08, 7, 7.4, 2.95, -18.5, 0x9b8468, { rz: .16 }); k.box('wood', .7, .95, 5.4, 5.9, .1, -18.5, 0x7d5a38); k.sign(12, 3.4, .85, 5.2, 2.45, -18.5, -PI / 2); for (let i = 0; i < 22; i++) k.box('gloss', .16, .24, .14, 5.8 + (i % 2) * .22, 1.06, -16.2 - (i >> 1) * .42, SHIRTS[R() * 8 | 0]); for (let i = 0; i < 3; i++) k.ball('glow', .07, 5.7, 2.3, -16.5 - i * 2, 0xffc877); k.person(6.8, -18, PI / 2, someone(R, 'front'), .14); bike(k, 5.2, -23, .5, 0x9c1f1f); } else { house(k, 7.4, -18, 8.5, R, D); bike(k, 5.4, -13, .35, [0x9c1f1f, 0x20242a, 0x2a5c9a][R() * 3 | 0]); }
    house(k, 7.0, -31.5, 9.5, R, D); if (seed & 1) palm(k, 5.7, -25, 8 + R() * 2, R); else tree(k, 6, -25.4, 6.5, R, D, 0xe4ffc4); tree(k, 16, -12, 9, R, D, 0xe9ffd0); palm(k, 15.5, -30, 10.5, R);
    for (let i = 0; i < 4; i++) { const z = -2 - i * 10.4; k.cyl('wood', .025, .04, 4.6, 4.75, 0, z, 0xcbb27c, { n: 6 }); for (let q = 0; q < 6; q++) k.box('fabric', .03, .5, .52 - q * .055, 4.75 - q * .02, 4.4 - q * .5, z + .28, [0xd63a2a, 0xf2b01e, 0x1f7a5a, 0xf6eedc][(i + q) % 4]); }
    for (let i = 0; i < 4 * D; i++) k.person(5.1 + R() * .7, -4 - R() * 34, -PI / 2 + (R() - .5) * 2, someone(R, R() < .3 ? 'up' : 'down'), .14);
  }
  pole(k, 4.95, -14.5); pole(k, 4.95, -34.5); for (let i = 0; i < 4; i++) { const x = 4.4 + i * .35, y = 6.9 - (i & 1) * .5; k.wire([x, y, -14.5], [x, y, -34.5], .5); k.wire([x, y, 5.5 - 5.5], [x, y, -14.5], .3); k.wire([x, y, -34.5], [x, y, -40], .06); }
  return k.build();
}

// Tent kitchens that open for sahur, in front of closed shophouses.
function tenda(k, z, w, R, sg, col) {
  const x0 = 5.2, x1 = 8.3; for (const x of [x0, x1]) for (const q of [-1, 1]) k.cyl('metal', .035, .035, x === x0 ? 2.45 : 2.9, x, 0, z + q * w / 2, 0x7c8486, { n: 6 });
  k.box('fabric', 3.7, .05, w + .3, (x0 + x1) / 2 - .1, 2.62, z, col, { rz: .13 }); k.box('fabric', .04, 1.0, w, x1, 1.6, z, col); for (const q of [-1, 1]) k.box('fabric', 2.9, 1.0, .03, (x0 + x1) / 2, 1.5, z + q * w / 2, new THREE.Color(col).multiplyScalar(.8));
  k.sign(sg, w - .3, 1.15, x0 - .06, 1.72, z, -PI / 2); k.sign(sg, 2.3, 1.0, (x0 + x1) / 2, 1.98, z + w / 2 + .03, 0); k.box('glow', .06, .06, w * .55, x0 + .5, 2.36, z, 0xe8f3ff); for (const q of [-1, 1]) k.ball('glow', .07, x0 - .02, 2.44, z + q * w * .42, 0xffc877);
  k.box('wood', .75, .06, w - .8, x0 + .5, .74, z, 0x9a6b3c); for (const q of [-1, 1]) k.box('wood', .6, .74, .06, x0 + .5, 0, z + q * (w / 2 - .6), 0x7a5230); k.box('gloss', .3, .06, w - .9, x0 - .22, .42, z, 0xd2342a); for (const q of [-1, 0, 1]) k.box('plain', .06, .42, .06, x0 - .22, 0, z + q * (w / 2 - .6), 0x3a3a3c);
  if (!LO) for (let i = 0; i < 7; i++) { const Z = z + (i - 3) * (w - 1.3) / 6; i & 1 ? k.cyl('gloss', .05, .04, .16, x0 + .55, .8, Z, [0xb5561a, 0xe8eef0][i >> 1 & 1], { n: 8 }) : k.cyl('gloss', .15, .1, .05, x0 + .5, .8, Z, 0xf4f1ea, { n: 10 }); }
  k.box('metal', .7, .85, 1.5, x1 - .7, 0, z - w * .2, 0x9aa09f); k.cyl('chrome', .24, .2, .22, x1 - .7, .85, z - w * .2, 0xb9bdbf, { n: 12 }); k.person(x1 - 1.35, z - w * .2 + .3, -PI / 2 + .3, someone(R, 'front')); k.person(x0 - .3, z + (R() - .5) * w * .5, -PI / 2, { ...someone(R, 'front'), sit: 1 }, .1); if (R() < .6) k.person(x0 - .55, z + w * .4, 0, someone(R, 'down'));
}
export function sideWarung(seed, D) {
  const k = new Kit(), R = rng(seed * 91 + 41); ground(k, 4.55, 5.2, 0xa9a196); curb(k, 4.5); const C = [0x2a5c9a, 0xd9731a, 0x1f7a5a, 0xb3281e], SG = [10, 14, 22, 13, 11, 12];
  for (let i = 0; i < 4; i++) { const z = -5.2 - i * 10; tenda(k, z, 5.6 + R() * .8, R, SG[(seed * 2 + i) % 6], C[(seed + i) % 4]); bike(k, 5.5, z - 4.4, .35 + R() * .2, SHIRTS[R() * 8 | 0]); }
  let z = 0; while (z > -CH + 2) { let w = 4 + R() * 1.8; if (CH + z - w < 3) w = CH + z; ruko(k, 9.4, z - w / 2, w, [6.6, 9.9][R() * 2 | 0], R); z -= w; }
  return k.build();
}

/* ---------- things that span the road ---------- */
function ketupat(k, x, y, z, s = 1) { k.cyl('plain', .008, .008, .4, x, y, z, 0x222222, { n: 3 }); for (const f of [1, -1]) for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { // woven coconut leaf
    const g = new THREE.PlaneGeometry(.068 * s, .068 * s), p = g.attributes.position; for (let q = 0; q < 4; q++) { const a = p.getX(q) + (i - 2) * .068 * s, b = p.getY(q) + (j - 2) * .068 * s, m = Math.max(Math.abs(a), Math.abs(b)) / (.17 * s); p.setXYZ(q, a, b, f * .1 * s * Math.sqrt(1 - m * .98)); } g.computeVertexNormals();
    k.geo('fabric', g, (i + j) & 1 ? 0xa9c93f : 0xdfe58a, x, y - .22, z, { rz: PI / 4, sh: 1 }); } for (const q of [-1, 1]) k.geo('fabric', new THREE.PlaneGeometry(.05, .42), 0xd8e07a, x + q * .05, y - .6, z, { rz: q * .16 }); }
export function cross(kind) {
  const k = new Kit(), bulbs = (z, y, n, w = 5) => { k.wire([-w, y, z], [w, y, z], .75, .012, 0x15130f, 14); for (let i = 1; i < n; i++) { const t = i / n; k.ball('glow', .058, lerp(-w, w, t), y - .75 * 4 * t * (1 - t) - .07, z, [0xffc266, 0xffc266, 0xffe2a8][i % 3], { n: 7, m: 5 }); } };
  if (kind === 'pasar') { for (let i = 0; i < 5; i++) { bulbs(-3 - i * 8, 4.9 + (i & 1) * .5, 19, 5.6); for (const x of [-2.6, 0, 2.6]) ketupat(k, x, 4.4 + (i & 1) * .5 + Math.abs(x) * .11, -3 - i * 8, 1.15); } }
  if (kind === 'kampung') for (let i = 0; i < 4; i++) { const z = -5 - i * 10, y = 5.2; k.wire([-5, y, z], [5, y, z], .6); for (let j = 1; j < 22; j++) { const t = j / 22, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.17, 0, 0, .17, 0, 0, 0, -.42, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); k.geo('fabric', g, [0xd63a2a, 0xf6eedc, 0x1f7a5a, 0xf2b01e][j % 4], lerp(-5, 5, t), y - .6 * 4 * t * (1 - t), z, { ry: Math.sin(j) * .5 }); } if (i & 1) bulbs(z - 5, 4.8, 15, 4.9); }
  if (kind === 'jpo') { const z = -20; k.box('metal', 30, .35, 2.8, 0, 6.3, z, 0x59777c); for (const s of [-1, 1]) { k.box('metal', 30, .1, .1, 0, 7.7, z + s * 1.35, 0x3c5458); for (let i = 0; i < 25; i++) k.box('metal', .06, 1.2, .06, -14.4 + i * 1.2, 6.6, z + s * 1.35, 0x3c5458); } k.box('metal', 30.6, .12, 3.4, 0, 9, z, 0x8fa3a4, { rx: .03 }); for (let i = 0; i < 6; i++) k.box('metal', .12, 2.4, .12, -14 + i * 5.6, 6.6, z + 1.3, 0x3c5458); for (const s of [-1, 1]) k.box('plaster', .8, 6.3, 1.6, s * 13.4, 0, z, 0xb9b2a4); k.sign(27, 9, 2.0, 0, 5.8, z + 1.5, 0); for (let i = 0; i < 9; i++) k.box('glow', 1.2, .05, .12, -13 + i * 3.25, 8.88, z, 0xdfeef2); }
  if (kind === 'gate') { const z = -6; for (const s of [-1, 1]) { k.box('plaster', .9, 6.2, .9, s * 5.1, 0, z, 0x135c4a); k.box('plaster', 1.15, .3, 1.15, s * 5.1, 6.2, z, 0xf2c14e); k.geo('gloss', lathe([[.5, 0], [.62, .25], [.5, .7], [.15, 1.05], [.001, 1.3]], 18), 0xf2c14e, s * 5.1, 6.5, z); } k.box('plaster', 10.4, 1.9, .4, 0, 5.0, z, 0x135c4a); k.sign(24, 9.3, 1.75, 0, 5.95, z + .22, 0); for (let i = 0; i < 24; i++) k.ball('glow', .07, -5 + i * .435, 4.92, z + .25, 0xffc266); for (const x of [-3, -1.5, 0, 1.5, 3]) ketupat(k, x, 4.7, z, 1.2); for (let i = 1; i < 4; i++) bulbs(-8 - i * 8, 5, 19, 5.6); }
  if (kind === 'gapura' || kind === 'gapuraM') { const z = -6; for (const s of [-1, 1]) { k.box('plaster', .8, 5, .8, s * 4.9, 0, z, 0xf3efe2); k.box('plaster', 1, .9, 1, s * 4.9, 0, z, 0xb3281e); k.box('plaster', 1.05, .25, 1.05, s * 4.9, 5, z, 0xb3281e); } k.box('plaster', 9.8, 1.5, .35, 0, 4.5, z, 0xf3efe2); k.sign(25, 7.6, 1.4, 0, 5.25, z + .2, 0); k.at(0, 6, z, PI / 2, () => gable(k, 1.4, 10.4, .8, 0, 0, 0, 0xb4532f, .2)); }
  // lamp positions match the light pools in the night shader (gfx.js)
  if (kind === 'malam' || kind === 'tenda' || kind === 'gapuraM') { lamp(k, 4.75, -14.5, 5.4, -1); lamp(k, -4.75, -34.5, 5.4, 1); }
  if (kind === 'malam') bulbs(-25, 4.9, 13, 4.9); if (kind === 'tenda') for (const z of [-5, -25]) bulbs(z, 5.2, 17, 5.4);
  return k.build();
}
export function skyline() { // hazy city silhouette that travels with the player
  const k = new Kit(), R = rng(44); for (let i = 0; i < 70; i++) { const a = -1.45 + i / 69 * 2.9, r = 300 + R() * 70, h = 26 + R() * 95 * (Math.abs(a) > .1 ? 1 : .35); k.box('fac' + (i % 3), 16 + R() * 20, h, 16, Math.sin(a) * r, -4, -Math.cos(a) * r, 0x8b8b90, { tile: 40, ry: -a }); }
  return k.build('fac0 fac1 fac2');
}
export function homeEnd(R = rng(9), D = 1) { // closes the street at z = 0, facing the runner
  const k = new Kit(); k.box('paving', 44, .12, 26, 0, 0, -13, 0xb3a489); const z = -11; k.box('plaster', 13, 3.5, 8, 0, .1, z - 4, 0xf3deae); k.box('plaster', 13.1, .55, 8.1, 0, .1, z - 4, 0x8a5a3c); k.at(0, 0, z - 4, PI / 2, () => gable(k, 8, 13, 2.8, 0, 3.6, 0, 0xb4532f, .7));
  k.box('roof', 14, .12, 3.6, 0, 3.05, z + 1.6, 0xb4532f, { rx: .2 }); for (const x of [-6, -2.2, 2.2, 6]) k.cyl('plaster', .13, .16, 2.8, x, .1, z + 2.9, 0xfbf6ea); k.box('plaster', 13, .28, 3.4, 0, .1, z + 1.7, 0xc9bba2); k.box('wood', 1.5, 2.3, .1, 0, .35, z + .02, 0x6b3f22); k.box('glow', 1.1, 2.0, .06, 0, .4, z + .07, new THREE.Color(0xffb05c).multiplyScalar(.2));
  for (const x of [-4.2, 4.2]) { k.box('wood', 2.2, 1.6, .1, x, 1.1, z + .02, 0xfbf6ea); k.box('glow', 1.9, 1.3, .08, x, 1.25, z + .05, new THREE.Color(0xffa850).multiplyScalar(.22)); for (const e of [-.6, 0, .6]) k.box('wood', .06, 1.4, .1, x + e, 1.2, z + .08, 0xfbf6ea); } for (const x of [-3.4, 0, 3.4]) k.ball('glow', .13, x, 2.75, z + 1.6, 0xffd9a0);
  for (const s of [-1, 1]) { k.box('plaster', 11, 1.1, .2, s * 8, 0, -4.2, 0xf3deae); k.box('plaster', 11, .1, .3, s * 8, 1.1, -4.2, 0x8a5a3c); k.box('plaster', .45, 1.9, .45, s * 2.4, 0, -4.2, 0xfbf6ea); k.ball('glow', .17, s * 2.4, 2.06, -4.2, 0xffd9a0); }
  k.box('wood', 2.6, .08, 1.3, 3.9, .95, -7.4, 0x8a5e38); for (const a of [-1.1, 1.1]) for (const b of [-.5, .5]) k.box('wood', .08, .85, .08, 3.9 + a, .1, -7.4 + b, 0x8a5e38); scatter(14, .55, 4, (a, b, r) => k.cyl('gloss', .08, .06, .16, 3.9 + a * 1.9, 1.03, -7.4 + b, [0xd7263d, 0xf4efe0, 0x4c9a2a, 0xe9a21a][r() * 4 | 0], { n: 10 }));
  k.person(-1.3, -7.2, PI, { hijab: true, shirt: 0x9c5b6b, veil: 0xe9ddc8, arm: 'up', c: .022 }, .12); k.person(1.35, -7.4, PI, { peci: true, shirt: 0xf4f1e8, pants: 0x4b2d5a, arm: 'up', c: .022 }, .12); k.person(.2, -6.6, PI, { who: 14, shirt: 0xe9a21a, arm: 'up', c: .022 }, .12);
  tree(k, -9, -8, 7.5, R, D, 0xe9ffd0); palm(k, 10, -9, 9.5, R); palm(k, -13, -15, 11, R); k.wire([-6, 3.4, -4.4], [6, 3.4, -4.4], .4); for (let i = 1; i < 16; i++) { const t = i / 16; k.ball('glow', .06, lerp(-6, 6, t), 3.33 - 1.6 * t * (1 - t), -4.4, 0xffc266); } for (const s of [-1, 1]) k.cyl('wood', .04, .05, 3.5, s * 6, 0, -4.4, 0x7a5a3a);
  return k.build();
}

/* ---------- obstacles: h = clear by jumping, slide = pass underneath, neither = change lane ---------- */
export const OBST = {
  barrier: { h: .95, d: .5, zones: [0], make(k) { for (const s of [-1, 1]) { k.box('metal', .08, 1.05, .5, s * .85, 0, 0, 0xe9e6dc); k.ball('glow', .075, s * .85, 1.13, 0, 0xff7a1a); } for (let j = 0; j < 2; j++) for (let i = 0; i < 8; i++) k.box('gloss', .26, .24, .05, -.9 + i * .257, .32 + j * .4, .05, i & 1 ? 0x18191b : 0xffc414); } },
  krat: { h: .95, d: .8, zones: [1, 3], make(k) { for (let i = 0; i < 4; i++) { const x = -.5 + (i & 1) * .98, y = (i >> 1) * .45; k.box('wood', .94, .42, .72, x, y, 0, [0xc9975a, 0xb07c42][i & 1]); k.box('plain', .84, .02, .62, x, y + .41, 0, 0x3a2a1a); } scatter(26, .3, 3, (a, b, R, i) => k.ball('gloss', .1, (i & 1 ? .48 : -.5) + a, .92, b * .9, i & 1 ? 0xe8821a : 0x79b22f, { n: 9 })); } },
  bangku: { h: .85, d: .6, zones: [2], make(k) { k.box('wood', 2, .09, .45, 0, .66, 0, 0xa8763f); for (const s of [-.85, .85]) for (const q of [-.16, .16]) k.box('wood', .08, .68, .08, s, 0, q, 0x7a532b); k.cyl('gloss', .2, .15, .3, -.5, .75, 0, 0xa8512f); k.box('plain', .5, .03, .34, .4, .75, 0, 0xf4efe0); } },
  spanduk: { slide: 1, map: 'sore', y: 1.12, d: .4, zones: [0, 1, 2], make(k, sg = 27) { for (const s of [-1, 1]) k.cyl('wood', .055, .07, 2.7, s * 1.12, 0, 0, 0xcbb27c, { n: 8 }); k.sign(sg, 2.2, .95, 0, 1.78, .02, 0); k.sign(sg, 2.2, .95, 0, 1.78, -.02, PI); for (let i = 0; i < 9; i++) k.box('gloss', .245, .15, .06, -.98 + i * .245, 1.13, 0, i & 1 ? 0x18191b : 0xffc414); for (const s of [-1, 1]) k.ball('glow', .08, s * 1.12, 2.76, 0, 0xff5a1a); } },
  umbul: { slide: 1, map: 'sahur', y: 1.12, d: .4, zones: [2, 3], make(k) { OBST.spanduk.make(k, 25); } },
  patrol: { d: 1.8, top: 1.9, zones: [], move: .15, call: 'tok', make(k) { // a column of youngsters waking the village with bamboo drums
    [[-.3, 1.25, 0x7a2f4f], [.32, .1, 0x1f7a5a], [-.25, -1.1, 0x2a5c9a]].forEach(([x, z, c], i) => { k.person(x, z, PI, { peci: i !== 1, shirt: [0xf4f1e8, 0xd9a13b, 0xe9e2d0][i], pants: c, arm: 'front' }); k.cyl('wood', .075, .075, .5, x - .0, 1.02, z + .38, 0xc9a052, { rz: PI / 2, n: 10 }); k.box('plain', .3, .03, .03, x, 1.33, z + .45, 0x2a1c12); });
    k.cyl('wood', .025, .03, 2.1, .62, .2, .2, 0x7d5a38, { n: 6 }); k.ball('glow', .13, .62, 2.38, .2, 0xff9a3a, { s: [1, 1.35, 1] }); k.cyl('wood', .025, .03, 2.0, -.68, .2, 1.1, 0x7d5a38, { n: 6 }); k.ball('glow', .12, -.68, 2.28, 1.1, 0xff9a3a, { s: [1, 1.35, 1] }); } },
  gerobak: { d: 1.2, top: 2.2, zones: [0, 1, 2, 3], make(k) { gerobak(k, 0, 0, 0, 0x2f7d5b, 8); k.person(0, -1.2, PI, { peci: true, shirt: 0xd9a13b, arm: 'front' }); } },
  angkot: { d: 2.3, top: 2, zones: [0, 1, 3], make(k) { car(k, 0, 0, PI, 0x2b8cc4, 1); } },
  motorP: { d: 1.1, top: 1.4, zones: [1, 2, 3], make(k) { bike(k, -.45, 0, .2, 0x9c1f1f); bike(k, .45, .1, .1, 0x20405f); } },
  ojek: { d: 1.1, top: 1.7, zones: [], move: .55, make(k) { bike(k, 0, 0, 0, 0x1f8a4c, 0x1f8a4c, 16); } },
  truk: { d: 8, plat: 1.75, zones: [0, 1, 3], make(k) { truck(k, 0xc8402a); } }, // ramp, then a flat bed you can run on
};
export const buildObst = id => { const k = new Kit(); OBST[id].make(k); return k.build(); };
export const platH = z => z > 3 ? (z > 8 ? 0 : (8 - z) / 5 * 1.75) : z > -8 ? 1.75 : 0; // height by local z on the truck
export function laneMarks() { const k = new Kit(); for (let i = 0; i < 10; i++) for (const x of [-1.25, 1.25]) k.box('mark', .11, .006, 1.9, x, 0, -2 - i * 4, 0xd9d4c6, { sh: 1 }); for (const x of [-3.9, 3.9]) k.box('mark', .1, .006, 40, x, 0, -20, 0xd9b45a, { sh: 1 }); return k.build(); }
