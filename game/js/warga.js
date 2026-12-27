// The people along the street: the six characters of the game in lighter versions, posed once and dressed in other colours.
// orang.bin holds a JSON header, then four levels of detail per person and one set of vertices per pose.
import * as THREE from 'three';
import { LITE, MAT, folkMat } from './gfx.js';

const url = f => new URL('../aset/' + f, import.meta.url).href, soon = p => Promise.race([p, new Promise((_, no) => setTimeout(no, 15000, Error('terlalu lama')))]);
// cells of the clothing picture, four per row
const LOOK = ['mas', 'mas', 'mas', 'mas', 'mbak', 'mbak', 'mbak', 'mbak', 'sarung', 'sarung', 'sarung', 'burt', 'burt', 'burt', 'bocil', 'bocil', 'ojol', 'ojol', 'ojol', 'mas'];
const MEN = [0, 1, 2, 3, 8, 9, 10, 17, 18, 19], PRAY = [8, 9, 10, 0, 19], WOMEN = [4, 5, 6, 7, 11, 12, 13], RIDE = [17, 18, 1, 2, 3], cache = {};
let F = null, buf, base;

// Resolves to false when the files cannot be reached; the plain figures from people.js then stay in place.
export async function loadFolk(ready) {
  try {
    const [b, map] = await soon(Promise.all([fetch(url('orang.bin')).then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); }), new THREE.TextureLoader().loadAsync(url(LITE ? 'orang-k.webp' : 'orang.webp'))]));
    await ready; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = LITE ? 2 : 8; MAT.orang = folkMat(map); const n = new Uint32Array(b, 0, 1)[0]; buf = b; base = 4 + n; F = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n)));
  } catch (e) { console.warn('Warga detail gagal dimuat', e); await ready; }
}

function body(look, pose, lod) {
  const key = [look, pose, lod].join(); if (cache[key]) return cache[key];
  const C = F[LOOK[look]], P = C.pose[pose], [io, ni, nv] = C.lod[lod], g = new THREE.BufferGeometry(), uv = new Uint16Array(buf, base + C.uv, nv * 2), cx = look % 4, cy = look >> 2;
  g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(buf, base + P.p, nv * 3), v => v / 16000), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, base + P.n, nv * 3), 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(uv, (v, i) => i & 1 ? 1 - (cy + 1 - v / 65535) / 5 : (cx + v / 65535) / 4), 2)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, base + io, ni), 1)); return cache[key] = g;
}
// a cap or helmet in head space, moved onto the posed head
const HAT = {
  peci: n => new THREE.CylinderGeometry(.088, .098, .085, n).scale(1, 1, 1.14).translate(0, .172, .012),
  helm: n => new THREE.SphereGeometry(.142, n, n * .6 | 0, 0, Math.PI * 2, 0, 2.05).scale(1, 1.06, 1.12).translate(0, .083, .012),
  kaca: n => new THREE.SphereGeometry(.148, n, 4, Math.PI * 1.12, Math.PI * .76, 1.02, .78).scale(1, 1.06, 1.12).translate(0, .083, .006),
};
function hat(kind, look, pose, n) {
  const key = [kind, LOOK[look], pose, n].join(); if (cache[key]) return cache[key]; const h = F[LOOK[look]].pose[pose].head;
  return cache[key] = HAT[kind](n).applyMatrix4(new THREE.Matrix4().set(h[0], h[3], h[6], h[9], h[1], h[4], h[7], h[10], h[2], h[5], h[8], h[11], 0, 0, 0, 1));
}

// o as in people.js bystander(), plus who: a fixed look. lod: 0 (close) to 3 (far). Returns null while the files are missing.
export function folk(o, seed, lod) {
  if (!F) return null; const r = Math.abs(Math.sin(seed * 12.99) * 43758.5) % 1, want = o.sit ? 'sit' : o.arm === 'up' ? 'up' : o.arm === 'front' ? 'front' : r * 97 % 1 < .3 ? 'hp' : 'down', all = o.hijab ? WOMEN : o.helm !== undefined ? RIDE : o.peci ? PRAY : MEN, able = all.filter(i => F[LOOK[i]].pose[want]), list = able.length ? able : MEN.filter(i => F[LOOK[i]].pose[want]);
  const look = o.who ?? list[r * list.length | 0], has = F[LOOK[look]].pose, pose = has[want] ? want : has.down ? 'down' : Object.keys(has)[0], n = [16, 12, 8, 6][lod], out = [['orang', body(look, pose, lod), 0xffffff]];
  if (o.helm !== undefined) out.push(['gloss', hat('helm', look, pose, n), o.helm], [LITE ? 'plain' : 'glass', hat('kaca', look, pose, n), 0x1a2024]); else if (o.peci && !o.hijab) out.push(['plain', hat('peci', look, pose, n), 0x15161a]);
  if (pose === 'hp' && lod < 2) { const h = has.hp.hand, key = 'telepon' + LOOK[look]; out.push(['plain', cache[key] ??= new THREE.BoxGeometry(.074, .15, .012).rotateX(-.5).translate(h[0] + .02, h[1] + .1, h[2] - .05), 0x0d0e10]); }
  return out;
}
