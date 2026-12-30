// Playable characters from the Microsoft Rocketbox library (MIT, see aset/LICENSE-rocketbox.md).
// Their joints carry the same names and rest pose as people.js, so every pose there works on them too.
import * as THREE from 'three';
import { LITE, MAT, skinMat, clamp, lerp } from './gfx.js';
import { applyPose, newPose, bagMesh, partGeo, POSE, jointOf, LEAN } from './people.js';

// part: gear modelled in people.js and fixed to one joint. hip: leg length against the actor who wore the capture suit.
const CHAR = {
  mas: { near: -.06, plumb: .24, reach: 1.15, fine: 1, part: { w: 0 }, on: 'chest', y: .02, z: -.03 }, mbak: { w: 1, reach: .84, fine: 1, part: { w: 1 }, on: 'chest', y: -.03, z: -.005 },
  sarung: { reach: .88 }, burt: { w: 1, reach: .64 }, bocil: { hip: .79 }, ojol: { part: { helm: 0x1c8a45 }, on: 'head', y: .025, z: -.03 },
}, url = f => new URL('../aset/' + f, import.meta.url).href;
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), UP = new THREE.Vector3(1, 0, 0), turn = new THREE.Euler();
const FINE = new Set(['clL', 'clR', 'toL', 'toR', 'haL', 'haR']); // small joints keep the captured motion
const tex = async (f, srgb) => { const t = await new THREE.TextureLoader().loadAsync(url(f)); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = LITE ? 2 : 8; return t; };

// Gives up after 15 seconds, so a stalled download never keeps the game from opening.
const soon = p => Promise.race([p, new Promise((_, no) => setTimeout(no, 15000, Error('terlalu lama')))]);
// ready: resolves once the shared materials exist, because the files may arrive first.
export async function loadHuman(name, ready) {
  const C = CHAR[name], [buf, map, normalMap] = await soon(Promise.all([fetch(url(name + '.bin')).then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); }), tex(name + '.webp', true), LITE || !C.fine ? null : tex(name + '-n.webp')])); await ready;
  const n = new Uint32Array(buf, 0, 1)[0], H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), V = H.verts, J = H.names.length; let o = 4 + n;
  const take = (T, k) => { const a = new T(buf, o, k); o += a.byteLength; return a; }, g = new THREE.BufferGeometry(), at = (id, a, s, norm) => g.setAttribute(id, new THREE.BufferAttribute(a, s, norm));
  at('position', Float32Array.from(take(Int16Array, V * 4).filter((_, i) => i % 4 < 3), v => v / 16000), 3); at('normal', take(Int8Array, V * 4), 4, true); at('uv', take(Uint16Array, V * 2), 2, true); at('skinIndex', take(Uint8Array, V * 4), 4); at('skinWeight', take(Uint8Array, V * 4), 4, true);
  const run = Float32Array.from(take(Int16Array, H.frames * J * 4), v => v / 32767); g.setIndex(new THREE.BufferAttribute(take(Uint16Array, H.index), 1));
  const bones = {}, list = H.names.map((id, i) => { const b = bones[id] = new THREE.Bone(), p = H.joint[i], q = H.joint[H.par[i]] ?? [0, 0, 0]; b.name = id; b.position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]); return b; });
  list.forEach((b, i) => H.par[i] >= 0 && list[H.par[i]].add(b));
  const mesh = new THREE.SkinnedMesh(g, skinMat(map, normalMap)); mesh.add(bones.hips); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(list)); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  if (C.part) { const c = H.joint[H.names.indexOf(C.on)], m = new THREE.Mesh(partGeo(C.part), MAT.body); m.position.set(-c[0], C.y - c[1], C.z - c[2]); m.castShadow = m.receiveShadow = true; bones[C.on].add(m); }
  const bag = bagMesh(); bones.haL.add(bag); const root = new THREE.Group(); root.add(mesh);
  const r = { root, mesh, bones, bag, w: C.w ?? 0, reach: C.reach ?? 1, near: C.near ?? .09, plumb: C.plumb ?? 0, pose: newPose(), human: { run, list, H, J, hip: H.hip.map(v => v * (C.hip ?? 1)), ids: H.names.map(jointOf) }, hipY: H.joint[0][1], k: 0 }; r.human.high = sprintHeight(r, H); return r;
}

// Hip height through one sprint stride: one foot carries the body, then it sails to the other foot.
const STEP = 48, sprint = newPose(), spot = new THREE.Vector3();
function sprintHeight(r, H) {
  const need = [], low = n => spot.setFromMatrixPosition(r.bones[n].matrixWorld).y, rest = n => H.joint[H.names.indexOf(n)][1];
  for (let i = 0; i < STEP; i++) { POSE.sprint(sprint, i / STEP * Math.PI, r.reach, r.near, r.plumb); applyPose(r, sprint); r.bones.hips.position.y = 0; r.root.updateMatrixWorld(true); need.push(Math.max(...['ftL', 'ftR', 'toL', 'toR'].map(n => rest(n) - low(n)), ...['toL', 'toR'].map(n => -spot.set(0, -rest(n), -.075).applyMatrix4(r.bones[n].matrixWorld).y))); } // the last pair is the tip of the shoe
  // half a stride per table: the right foot lands at .05 turns and lifts off at .27
  const at = t => need[Math.round(t * 2 * STEP) % STEP], up = .27, down = .55;
  return need.map((v, i) => { let t = i / STEP / 2; if (t < .05) t += .5; if (t <= up) return v; const u = (t - up) / (down - up); return Math.max(v, lerp(at(up), at(down), u) + .04 * 4 * u * (1 - u)); });
}
// Below a sprint the runner uses the motion-captured jog, blended over the hand-made poses while the runner is on the ground.
export function poseHuman(r, roll, on, phase, dt, speed = 0) {
  applyPose(r, r.pose, roll); const { run, list, H, J, hip, ids, high } = r.human, k = r.k = clamp(r.k + (on ? dt : -dt) * 7);
  if (k > 0) {
    const e = k * k * (3 - 2 * k), t = ((((phase / Math.PI - .5) / 2 + H.peak) % 1 + 1) % 1) * H.frames, f0 = Math.floor(t) % H.frames, f1 = (f0 + 1) % H.frames, u = t - Math.floor(t);
    const q = clamp((speed - 4) / 8), sp = q * q * (3 - 2 * q); if (sp) { POSE.sprint(sprint, phase, r.reach, r.near, r.plumb); sprint[jointOf('hips')] += sprint[LEAN]; }
    for (let i = 0; i < J; i++) {
      qa.fromArray(run, (f0 * J + i) * 4); qb.fromArray(run, (f1 * J + i) * 4); qa.slerp(qb, u); const a = ids[i];
      if (sp && a !== undefined && !FINE.has(H.names[i])) qa.slerp(qb.setFromEuler(turn.set(sprint[a], sprint[a + 1], sprint[a + 2])), sp); list[i].quaternion.slerp(qa, e);
    }
    const s = ((phase / Math.PI) % 1 + 1) % 1 * STEP, s0 = s | 0, tall = lerp(high[s0], high[(s0 + 1) % STEP], s - s0);
    r.bones.hips.position.y = lerp(r.bones.hips.position.y, lerp(lerp(hip[f0], hip[f1], u), tall, sp), e); r.bones.hips.rotation.z += roll * e;
  } else for (const n of ['clL', 'clR', 'toL', 'toR']) r.bones[n].quaternion.identity();
  hangBag(r, phase);
}
// the takjil bag always hangs straight down from the hand
export function hangBag(r, phase) {
  qc.identity(); for (const n of ['hips', 'spine', 'chest', 'clL', 'uaL', 'faL', 'haL']) qc.multiply(r.bones[n].quaternion); r.bag.quaternion.copy(qc.invert()).multiply(qa.setFromAxisAngle(UP, Math.sin(phase) * .3));
}
