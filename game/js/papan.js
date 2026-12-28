import * as THREE from 'three';
import { LITE, MAT, adMat } from './gfx.js';
import { Kit } from './props.js';
import { SIZE, lettering, picture } from './lukis.js';

// Banner slots. The list lives in game/papan/daftar.json, so a new banner never needs a code change.
// Ad blockers match words like "iklan" and "banner" in file names: keep them out of every path the game loads.
const HERE = new URL('../papan/', import.meta.url);
const ads = { papan: [], spanduk: [] }, house = {}, parts = {}, low = [], turn = { gerobak: 0, plang: 0 }; let first = 0;

const today = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const running = a => a && a.nama && (!a.mulai || a.mulai <= today()) && (!a.sampai || today() <= a.sampai);

const photos = new Map();
function withPhoto(a, paint) { // one download per advertiser, shared by every place that shows it
  if (!a.foto) return; let p = photos.get(a.foto); if (!p) photos.set(a.foto, p = new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = new URL(a.foto, HERE); }));
  p.then(paint, () => console.warn('Foto usaha tidak ketemu:', a.foto));
}
function face(kind, a, file) {
  const [W, H] = SIZE[kind], c = document.createElement('canvas'), q = LITE ? .5 : 1; c.width = W * q; c.height = H * q; const x = c.getContext('2d'); x.scale(q, q); lettering(x, W, H, a); const m = adMat(c); if (!file) withPhoto(a, img => { lettering(x, W, H, a, img); m.map.needsUpdate = true; });
  if (file) { // the lettering stays up until the picture arrives, and for good if it never does
    const i = new Image(); i.onload = () => { picture(x, W, H, i, a.warna); m.map.needsUpdate = true; };
    i.onerror = () => console.warn('Gambar iklan tidak ketemu:', file); i.src = new URL(file, HERE);
  }
  return m;
}
// Food carts and low boards on the road. The advertiser's name goes over the painted sign, so without one the original sign stays.
// Each face: canvas size, then planes as [width, height, y, z] in front of the painted ones. The cart has its roof sign on the lower strip.
const ROAD = { gerobak: { W: 768, H: 440, cut: 265, at: [[1.45, .5, .8, .45], [1.6, .36, 2, .635]] }, plang: { W: 1024, H: 442, cut: 442, at: [[2.2, .95, 1.78, .035]] } };
const WEARS = { gerobak: 'gerobak', spanduk: 'plang', umbul: 'plang' };
function roadFace(kind, a) {
  const { W, H, cut } = ROAD[kind], q = LITE ? .5 : 1, c = document.createElement('canvas'); c.width = W * q; c.height = H * q; const x = c.getContext('2d'); x.scale(q, q);
  // the cart keeps the name on its roof, so the panel below is free for the photo, the goods and the contact
  const [one, two] = [a.teks, a.kontak].filter(Boolean), main = kind === 'gerobak' ? { ...a, nama: one || a.nama, teks: two, kontak: '' } : { ...a, alamat: '' };
  const paint = img => { x.save(); lettering(x, W, cut, main, img); if (cut < H) { x.translate(0, cut); lettering(x, W, H - cut, { ...a, teks: '', kontak: '' }); } x.restore(); }; paint();
  const m = adMat(c); withPhoto(a, img => { paint(img); m.map.needsUpdate = true; }); return m;
}
function roadShape(kind) {
  const { H, cut, at } = ROAD[kind], v = 1 - cut / H, g = new THREE.BufferGeometry(), P = [], N = [], T = [], I = [];
  at.forEach(([w, h, y, z], n) => { const [lo, hi] = n ? [0, v] : [v, 1]; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(a * w / 2, y + b * h / 2, z); N.push(0, 0, 1); T.push((a + 1) / 2, b < 0 ? lo : hi); } I.push(...[0, 1, 2, 0, 2, 3].map(i => i + n * 4)); });
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); return g;
}
const roadMesh = (kind, a) => { const m = new THREE.Mesh(shapes[kind] ??= roadShape(kind), a[kind]); m.receiveShadow = true; return m; }, shapes = {};
export function dress(o, map) {
  const kind = WEARS[o.id], list = kind ? low.filter(a => a[kind] && (!a.map || a.map === map)) : []; if (!list.length) return o;
  const a = list[(first + (kind === 'plang' ? 1 : 0) + turn[kind]++) % list.length]; o.g.add(roadMesh(kind, a)); if (a.id) o.ad = { kind, id: a.id }; return o;
}
export async function loadAds() {
  let d = {}; try { const r = await fetch(new URL('daftar.json', HERE), { cache: 'no-cache', signal: AbortSignal.timeout(4000) }); if (r.ok) d = await r.json(); } catch (e) { console.warn('Daftar iklan gagal dibaca', e); }
  for (const a of Array.isArray(d.iklan) ? d.iklan : []) if (running(a)) {
    for (const k in ads) if (a[k] !== false) ads[k].push({ id: a.id, map: a.map, m: face(k, a, a[k]) });
    const o = { a, id: a.id, map: a.map }; for (const k in ROAD) if (a[k] !== false) o[k] = roadFace(k, a); low.push(o);
  }
  const own = { nama: 'PASANG BANNER DI SINI', teks: 'Ruang iklan buat UMKM', kontak: d.kontak }; for (const k in ads) house[k] = face(k, k === 'spanduk' && d.kontak ? { ...own, teks: '' } : own); // one short line stays readable up there
  const B = (w, h) => new THREE.PlaneGeometry(w, h);
  // roadside board on one post; x = 0 is the middle of the board, y = 0 the ground
  const board = (w, h, y, px) => { const k = new Kit(); k.cyl('metal', .1, .13, y + h, px, 0, -.2, 0x4d585c, { n: 10 }); k.box('metal', w + .24, h + .24, .14, 0, y - .12, -.09, 0x39454a); for (const q of [-.3, 0, .3]) { k.box('metal', .05, .05, .6, q * w, y + h + .16, .26, 0x4d585c); k.box('glow', .34, .06, .12, q * w, y + h + .11, .54, 0xfff0d2); } return [k.build(), B(w, h), y + h / 2]; };
  const cloth = (w, h, y) => { const k = new Kit(); for (const s of [-1, 1]) for (const q of [0, 1]) k.wire([s * w / 2, y + q * h, 0], [s * 5.2, y + .1 + q * (h + .1), 0], .05, .016); k.box('fabric', w, h, .02, 0, y, -.03, 0xe9e2d0); return [k.build(), B(w, h), y + h / 2]; };
  parts.kota = board(6.4, 3.2, 3.3, 2.2); parts.gang = board(4.8, 2.4, 3.5, -1.6); parts.kain = cloth(8, 2, 4.0); parts.jembatan = [new THREE.Group(), B(11, 2.75), 5.6];
}
function put(part, kind, m, x, z) {
  const [frame, geo, y] = parts[part], g = frame.clone(), f = new THREE.Mesh(geo, m);
  const o = new THREE.Group(); f.position.y = y; f.receiveShadow = true; o.add(g, f); o.position.set(x, 0, z); o.traverse(q => { q.layers.set(2); q.layers.enable(3); }); return o;
}
// The advertiser for the result screen: a different one each run.
export function runAd(map) { const l = low.filter(o => !o.map || o.map === map), a = l.length ? l[first % l.length].a : null, pic = a && (a.foto || a.papan); return a && { ...a, gambar: pic ? new URL(pic, HERE).href : '' }; }
export const shuffleAds = () => { first = Math.random() * 1000 | 0; turn.gerobak = turn.plang = 0; };
// Every fourth street chunk has a roadside board and every fourth one a banner over the road. Without any advertiser only half of them are used.
export function adsAt(i, zone, map, over) {
  const kind = i % 4 === 1 ? 'papan' : i % 4 === (zone === 0 ? 2 : 3) ? 'spanduk' : null; if (i < 0 || !kind || /^gapura|gate/.test(over ?? '')) return null;
  const list = ads[kind].filter(a => !a.map || a.map === map); if (!list.length && i % 8 !== (kind === 'papan' ? 1 : zone === 0 ? 6 : 7)) return null;
  const a = list.length ? list[(first + (i >> 2)) % list.length] : null, m = a ? a.m : house[kind], tag = o => { if (a?.id) o.userData.ad = { id: a.id, z: -o.position.z }; return o; };
  if (kind === 'spanduk') return tag(over === 'jpo' ? put('jembatan', kind, m, 0, -18.42) : put('kain', kind, m, 0, -22));
  const o = zone === 0 ? put('kota', kind, m, 7.3, -20) : put('gang', kind, m, 6.3, -39.2); o.rotation.y = -.16; return tag(o); // always on the right: the shopping note covers the left
}
// one of each, so the loading screen can upload them all
export const adSamples = () => { const o = Object.entries(parts).map(([p]) => put(p, '', house[p === 'kain' || p === 'jembatan' ? 'spanduk' : 'papan'], 0, 0)); for (const k in ads) for (const a of ads[k]) o.push(put('jembatan', k, a.m, 0, 0)); for (const a of low) for (const k in ROAD) if (a[k]) o.push(roadMesh(k, a)); return o; };
