// The other shoppers: they run the same street, race for the same food and shove back.
import * as THREE from 'three';
import { clamp, lerp } from './gfx.js';
import { loadHuman, poseHuman, hangBag } from './human.js';
import { makeRunner, POSE, applyPose, mixPose, newPose, rollBody, rollStep } from './people.js';
import { OBST, platH } from './props.js';

export const CAST = [
  { name: 'Pak Sarung', file: 'sarung', bold: .5, spec: { q: 1.55, shirt: 0xf3efe4, shirt2: 0xe2dccb, pants: 0x2b2d33, sarong: 0x7a2f4f, sarong2: 0xd9b25a, peci: 1, bag: 0, shoe: 0x5a3a22 } },
  { name: 'Bu RT', file: 'burt', bold: .75, spec: { q: 1.55, w: 1, shirt: 0xc2387a, pants: 0x3b2b4a, veil: 0xf2c14e, bag: 0x2f7d5b, bagD: 0x174a34 } },
  { name: 'Bocil', file: 'bocil', bold: .3, size: .95, plain: .74, spec: { q: 1.6, shirt: 0xf28a1c, shirt2: 0xd86f0c, pants: 0x274a8a, bag: 0, shoe: 0xe03131 } },
  { name: 'Bang Ojol', file: 'ojol', bold: 1, spec: { q: 1.55, shirt: 0x1f9a4d, shirt2: 0x14763a, pants: 0x20242c, helm: 0x1c6e3c, sleeve: 1, bag: 0, shoe: 0x22252a } },
];
export const loadRivals = ready => Promise.all(CAST.map(async c => {
  let r; try { r = await loadHuman(c.file, ready); } catch (e) { console.warn('Karakter detail gagal dimuat', e); await ready; r = makeRunner(c.spec); }
  r.root.scale.setScalar((r.human ? c.size : c.plain ?? c.size) ?? 1); r.root.visible = false; return Object.assign(r, { name: c.name, bold: c.bold, tmp: newPose() });
}));

const HOME = [6, -5, 11, -9], LANES = [0, 1, -1, 0], ACT = .16;
export function resetRivals(foes) { foes.forEach((r, i) => Object.assign(r, { d: HOME[i], lane: LANES[i], x: LANES[i] * 2.5, y: 0, vy: 0, v: 2, n: 0, stun: 0, slide: 0, want: HOME[i], wt: 2 + i, cool: 6 + i * 3, tele: 0, firm: 0, spin: 0, think: i * .04, phase: i * 1.7, roll: 0, seen: new WeakMap() })); }

const heavy = t => !(t.h || t.slide || t.plat);
const blocked = (obst, lane, d, pad = 1.2) => { for (const o of obst) { const t = OBST[o.id]; if (o.lane === lane && !o.dead && (heavy(t) || t.plat) && Math.abs(o.z - d) < t.d + pad) return true; } return false; };
export { blocked };

// ctx: { s, items, obst, top, wanted, take(r,o), shove(r), warn(r) }
export function updateRivals(foes, dt, ctx) {
  const { s, items, obst, top } = ctx; let hot = null; for (const o of items) if (o.hot && o.z > s.dist - 1 && o.z < s.dist + 55 && (!hot || o.z < hot.z)) hot = o;
  foes.forEach((r, i) => {
    r.stun -= dt; r.slide -= dt; r.cool -= dt; r.wt -= dt; r.think -= dt; r.firm -= dt; let off = r.d - s.dist;
    if (r.wt < 0) { r.wt = 2.6 + Math.random() * 3.4; r.want = Math.random() < .55 ? 2 + Math.random() * 10 : -7 + Math.random() * 9; }
    let want = r.want; if (hot) want = hot.pull[i]; if (r.tele > 0) want = 0; if (s.dist > ctx.goal - 90) want = -16;
    const v = r.stun > 0 ? top * .35 : top + clamp((want - off) * .75, -.3 * top, .2 * top); r.v = lerp(r.v, v, 1 - Math.exp(-6 * dt)); const before = r.d; r.d = Math.min(r.d + r.v * dt, s.dist + 30);
    if (off < -24) { r.d = s.dist - 20; r.stun = 0; r.lane = [0, -1, 1].find(l => !blocked(obst, l, r.d, 3)) ?? r.lane; r.x = r.lane * 2.5; }
    // keep a body length between runners in one lane
    for (const q of [...foes, null]) { if (q === r) continue; const qd = q ? q.d : s.dist, ql = q ? q.lane : s.lane, g = r.d - qd; if (ql === r.lane && Math.abs(g) < 1.7 && r.stun <= 0) r.d += (g >= 0 ? 1 : -1) * Math.min(3.2 * dt, 1.7 - Math.abs(g)); }
    for (const o of obst) { const t = OBST[o.id]; if (heavy(t) && !t.move && !o.dead && o.lane === r.lane && before <= o.z && r.d > o.z - t.d - .9 && r.d < o.z + t.d) { r.d = Math.max(before - .2, o.z - t.d - 1); r.v = 1; } }

    const onRamp = [...obst].some(o => OBST[o.id].plat && o.lane === r.lane && o.z - r.d < 9 && o.z - r.d > -9), grounded = r.y <= r.g + .05 || r.vy === 0;
    if (r.think < 0 && r.stun <= 0 && r.tele <= 0 && !onRamp && grounded) {
      r.think = ACT; let best = r.lane, bc = 1e9;
      for (const l of [-1, 0, 1]) {
        if (Math.abs(l - r.lane) > 1) continue; let c = l === r.lane ? 0 : 3; if (l !== r.lane && blocked(obst, l, r.d + 2, 2.6)) c += 400;
        for (const o of obst) { const t = OBST[o.id], z = o.z - r.d; if (o.lane === l && !o.dead && heavy(t) && z > -t.d - 1 && z < t.d + r.v * (t.move ? 1.9 : 1.25)) c += 120; }
        for (const o of items) { const z = o.z - r.d; if (o.lane !== l || z < .5 || z > 22 || o.trap) continue; if (!r.seen.has(o)) r.seen.set(o, Math.random()); c -= o.hot ? 60 : r.seen.get(o) < .62 ? 14 : 0; }
        for (const o of items) if (o.trap && o.lane === l && o.z > r.d && o.z < r.d + 9) c += 9;
        if (l !== r.lane && l === s.lane && Math.abs(r.d - s.dist) < 2.4) c += 30; if (l === s.lane && r.d < s.dist) c += 12; if (c < bc) { bc = c; best = l; }
      }
      r.lane = best;
    }
    // shove: a short warning over the head, then a lunge into the player's lane
    off = r.d - s.dist; const side = Math.abs(r.lane - s.lane) === 1;
    if (r.tele > 0) { r.tele -= dt; if (!side || r.stun > 0) r.tele = 0; else if (r.tele <= 0) { r.cool = 11 - r.bold * 4 + Math.random() * 4; if (Math.abs(off) < 2.4 && s.stun <= 0 && Math.abs(s.y - r.y) < .7) ctx.shove(r); } }
    else if (side && r.cool < 0 && r.stun <= 0 && s.stun <= 0 && s.safe <= 0 && Math.abs(off) < 2.4 && !hot && Math.random() < r.bold * dt * 9) { r.tele = .75; ctx.warn(r); }

    let g = 0; for (const o of obst) if (OBST[o.id].plat && o.lane === r.lane && Math.abs(r.x - o.lane * 2.5) < 1.3) g = Math.max(g, platH(o.z - r.d)); r.g = g; if (r.y < g || (r.vy <= 0 && r.y - g < .3)) { r.y = g; r.vy = 0; } else { r.vy -= 27 * dt; r.y = Math.max(g, r.y + r.vy * dt); if (r.y === g) r.vy = 0; }
    if (r.vy > 0) r.y += 0; for (const o of obst) { const t = OBST[o.id], z = o.z - r.d; if (o.lane === r.lane && z > 0 && z < r.v * .27 && r.y < g + .05) { if (t.h && r.vy === 0) { r.vy = 9.4; r.y += .31; } else if (t.slide && r.slide < .15) r.slide = .7; } }
    for (const o of items) if (o.lane === r.lane && !o.trap && Math.abs(o.z - r.d) < .8 && r.stun <= 0 && Math.abs(o.y - .95 - r.y) < 1.5) ctx.take(r, o);
    const px = r.x; r.x += ((r.lane * 2.5 + (r.tele > 0 ? Math.sign(s.x - r.x) * .5 : 0)) - r.x) * (1 - Math.exp(-11 * dt)); r.roll = lerp(r.roll, clamp((r.x - px) / dt * -.035, -.32, .32), 1 - Math.exp(-12 * dt));
  });
}
// steps get quicker with speed, but above a sprint the strides get longer instead
export const stride = v => 5.2 + Math.min(v, 17) * .62 + Math.max(0, v - 17) * .28;
export function animateRivals(foes, dt, clock, run) {
  for (const r of foes) {
    if (!run) r.v = Math.max(0, r.v - 9 * dt), r.d += r.v * dt; r.phase += dt * stride(r.v) * (r.v > .4 ? 1 : 0); const t = r.tmp;
    r.spin = rollStep(r.spin, dt); if (r.spin > .55) POSE.tuck(t, clock); else if (r.v < .8) POSE.idle(t, clock + r.phase); else if (r.stun > .15) POSE.fall(t, clock); else if (r.slide > 0 && r.y < .3) POSE.slide(t); else if (r.vy !== 0) POSE.jump(t, r.vy / 9); else POSE.run(t, r.phase, 1, r.w);
    mixPose(r.pose, t, r.vy === 0 && r.stun <= 0 && r.slide <= 0 ? 1 - Math.exp(-dt * 30) : 1 - Math.exp(-dt * 16)); if (r.human) poseHuman(r, r.roll, r.v >= .8 && r.stun <= .15 && r.spin <= 0 && !(r.slide > 0 && r.y < .3) && r.vy === 0, r.phase, dt, r.v); else applyPose(r, r.pose, r.roll); r.root.position.set(r.x, r.y, -r.d); r.root.rotation.y = r.roll * .9; if (r.spin > 0) { rollBody(r, r.spin, r.tilt, r.y); if (r.human) hangBag(r, r.phase); }
    r.bag.scale.setScalar(lerp(r.bag.scale.x, r.n ? .7 + Math.min(r.n, 20) * .035 : .001, .2)); if (!r.human) r.bag.rotation.set(-r.bones.faL.rotation.x - r.bones.uaL.rotation.x + Math.sin(r.phase) * .3, 0, 0);
  }
}
