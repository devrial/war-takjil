import * as THREE from 'three';
import { LITE, setLite, U, MAT, rng, clamp, lerp, smooth, makeMaterials, makeSigns, makeSky, setTimeOfDay, Post, Mirror } from './gfx.js';
import { loadHuman, poseHuman, hangBag } from './human.js';
import { loadFolk } from './warga.js';
import { makeRunner, POSE, applyPose, mixPose, newPose, rollBody, rollStep } from './people.js';
import { Clouds } from './langit.js';
import { makeParticles } from './partikel.js';
import { CH, ITEMS, OBST, buildItem, buildObst, platH, sideOffice, sidePasar, sideKampung, sideWarung, lowDetail, mergeSides, setFolk, cross, skyline, homeEnd, laneMarks } from './props.js';
import { stride, CAST, loadRivals, resetRivals, updateRivals, animateRivals, blocked } from './rivals.js';
import { loadAds, adsAt, adSamples, shuffleAds, dress, runAd } from './papan.js';
import { runStart, tally, send, waiting } from './hitung.js';
import { initAudio, setSound, hold, play, music, tempo } from './audio.js';

const $ = id => document.getElementById(id), LANE = 2.5, CHUNKS = 43, GOAL = CHUNKS * CH, ZONE = [0, 13, 28], LIMIT = 120, HIT_COST = 6;
// Running speed in m/s at a distance: grows by the same amount every second, from 13 at the office to 27 near home.
const pace = d => Math.sqrt(169 + 560 * clamp(d / (GOAL * .9)));
const PTS = { list: 100, off: 10, hot: 300, trap: -50, order: 500, change: 10, home: 300, sec: 10 }, RANK = [500, 300, 150, 0, 0];
// prices are in thousands of rupiah; a note comes with its cost plus a little slack
const SLACK = 1.22, rp = n => `Rp${n}.000`;
// zones: 0 office, 1 takjil market, 2 village, 3 sahur stalls. Both maps share the length, the stage limits and the time.
const MAPS = {
  sore: {
    id: 'sore', zones: [0, 1, 2], cross: ['jpo', 'pasar', 'kampung', 'gate', 'gapura'], over: i => i === ZONE[1] ? 'gate' : i === ZONE[2] ? 'gapura' : i >= ZONE[2] ? 'kampung' : i >= ZONE[1] ? 'pasar' : i % 4 === 2 ? 'jpo' : null, mover: 'ojek', best: 'best',
    food: ['kolak', 'esbuah', 'kurma', 'gorengan', 'cendol', 'klepon', 'kelapa', 'lapis'], trap: ['sandal', 'petasan', 'kaus'], orders: ['Pesanan Ibu', 'Titipan tetangga', 'Buat anak masjid', 'Pesanan Bapak', 'Tambahan Ibu'],
    lead: 'Rebutan takjil sama empat saingan, belanja jangan sampai lewat budget, lalu sampai rumah sebelum adzan maghrib.', clock: 'Menuju maghrib', stops: ['Kantor', 'Pasar', 'Rumah'], enter: ['', 'Masuk pasar takjil', 'Masuk kampung, rumah sudah dekat'], word: 'takjil', wrong: 'bukan takjil',
    home: 'Sampai rumah sebelum maghrib!', late: 'Maghrib tiba, waktunya berbuka', call: 'bedug', endHome: 'Alhamdulillah, sampai rumah', endLate: 'Berbuka di jalan', subHome: t => `Masih ada ${t} sebelum adzan. Takjilnya langsung digelar di teras.`, subLate: m => `Adzan berkumandang ${m} meter dari rumah. Batalkan puasa dulu, pulangnya jalan santai.`,
  },
  sahur: {
    id: 'sahur', night: 1, zones: [2, 3, 2], cross: ['malam', 'tenda', 'gapuraM'], over: i => i === ZONE[1] || i === ZONE[2] ? 'gapuraM' : i >= ZONE[1] && i < ZONE[2] ? 'tenda' : 'malam', mover: 'patrol', best: 'best-sahur',
    food: ['nasi', 'telur', 'tempe', 'ayam', 'sop', 'teh', 'air', 'kurma'], trap: ['bantal', 'sandal', 'kaus'], orders: ['Pesanan Ibu', 'Titipan Bapak', 'Buat adik', 'Titipan tetangga', 'Tambahan Ibu'],
    lead: 'Keluar rumah gelap-gelap, borong lauk di warung sahur sebelum direbut orang, lalu balik ke rumah sebelum imsak.', clock: 'Menuju imsak', stops: ['Kampung', 'Warung', 'Rumah'], enter: ['', 'Masuk deretan warung sahur', 'Balik ke kampung, rumah sudah dekat'], word: 'lauk', wrong: 'ga bisa dimakan',
    home: 'Sampai rumah sebelum imsak!', late: 'Sudah imsak, lauknya masih di jalan', call: 'imsak', endHome: 'Sahur aman, sampai rumah', endLate: 'Keburu imsak', subHome: t => `Masih ada ${t} sebelum imsak. Lauknya langsung dibagi di meja.`, subLate: m => `Masih ${m} meter lagi ke rumah. Minum dulu mumpung belum adzan subuh.`,
  },
};
const touch = matchMedia('(pointer: coarse)').matches, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('wt-' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('wt-' + k, JSON.stringify(v)); } catch { } } };

let M = store.get('menang', false) && MAPS[store.get('map', 'sore')] || MAPS.sore;

/* ---------- renderer and quality ---------- */
const QUAL = {
  tinggi: { max: 1.75, shadow: 2048, refl: .5, msaa: 4, ahead: 7, dens: 1, rays: true, blur: 1 },
  sedang: { max: 1, shadow: 1024, refl: .34, msaa: 2, ahead: 5, dens: .7, rays: true, blur: 1 },
  ringan: { max: 1.25, shadow: 1024, refl: 0, msaa: 2, ahead: 4, dens: .5, rays: false, blur: 0 },
};
let mode = store.get('gfx', 'auto'), Q, scale = 1, renderer;
const gpu = (() => { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return ''; const e = g.getExtension('WEBGL_debug_renderer_info'), n = g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER); g.getExtension('WEBGL_lose_context')?.loseContext(); return String(n); })();
const weak = () => /intel|swiftshader|basic render|radeon\(tm\) graphics/i.test(gpu);
// Budget phones (Snapdragon 6xx, older Helio) use the lite path in every graphics mode; the mode then only picks the resolution.
if (touch && (mode === 'ringan' || (navigator.deviceMemory ?? 8) <= 4 || /adreno\D*([3-5]\d\d|6[01]\d)\b|mali-(t|g[357][0-2]\b)|powervr/i.test(gpu))) setLite();
const PHONE = { max: 2, shadow: 512, refl: 0, msaa: 0, ahead: 3, dens: .5, rays: false, blur: 0 }, PIXELS = { tinggi: .8e6, sedang: .55e6 };
// Built-in GPUs cannot fill a full screen at 60 fps: same effects, fewer pixels, edges smoothed in the final pass instead of MSAA.
const LEAN = { msaa: 0, shadow: 1024, dens: .7, ahead: 5 }, BUDGET = 0.78e6;
const quality = () => { if (LITE) return PHONE; const k = mode === 'auto' ? (touch ? 'ringan' : weak() ? 'sedang' : 'tinggi') : mode, q = QUAL[k] ?? QUAL.sedang; return weak() && !touch ? { ...q, ...LEAN, dens: Math.min(q.dens, LEAN.dens), ahead: Math.min(q.ahead, LEAN.ahead) } : q; };
try { renderer = new THREE.WebGLRenderer({ canvas: $('cv'), antialias: LITE, powerPreference: 'high-performance', stencil: false }); }
catch { $('load').classList.add('err'); $('loadmsg').textContent = 'Browser ini tidak bisa menjalankan grafik 3D (WebGL 2). Coba aktifkan akselerasi hardware atau pakai browser lain.'; throw new Error('WebGL tidak tersedia'); }
Q = quality(); renderer.toneMapping = LITE ? THREE.CustomToneMapping : THREE.NoToneMapping; renderer.shadowMap.enabled = !LITE; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(62, 1, .1, 620); cam.layers.enable(1); cam.layers.enable(2);
// layers: 0 shared, 1 main view only, 2 street seen by the main view, 3 low-detail street for shadows and reflections
const shCam = new THREE.PerspectiveCamera(1, 1, .01, .02), shRT = new THREE.WebGLRenderTarget(2, 2); shCam.layers.enable(3); shCam.position.y = -500;
const post = new Post(renderer), mirror = new Mirror(renderer); mirror.c.layers.enable(3);
const sun = new THREE.DirectionalLight(0xffffff, 1), hemi = new THREE.HemisphereLight(0xffffff, 0x886644, 1), fill = new THREE.DirectionalLight(0xbcd0ff, .5), glowP = new THREE.PointLight(0xffb060, 0, 16, 1.6), L = { sun, hemi, envI: 1 };
sun.castShadow = true; Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 44, bottom: -34, near: 1, far: 330 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .035;
scene.add(sun, sun.target, hemi); if (!LITE) scene.add(fill, fill.target, glowP); fill.position.set(-.4, .8, 1);

const pointH = { value: 600 }; // pixels per metre at one metre, for point sizes
function resize() {
  const w = innerWidth, h = innerHeight, d = Math.min(devicePixelRatio || 1, Q.max), r = d * scale * (LITE ? Math.min(1, Math.sqrt((PIXELS[mode] ?? .38e6) / (w * h * d * d))) : weak() && !touch ? Math.min(1, Math.sqrt(BUDGET / (w * h * d * d))) : 1); renderer.setPixelRatio(1); renderer.setSize(Math.max(2, w * r | 0), Math.max(2, h * r | 0), false);
  const s = renderer.getSize(new THREE.Vector2()); if (!LITE) post.size(s.x, s.y, Q.msaa); if (Q.refl) mirror.size(s.x * Q.refl, s.y * Q.refl); cam.aspect = w / h; cam.updateProjectionMatrix(); pointH.value = s.y / (2 * Math.tan(cam.fov * Math.PI / 360));
}

/* ---------- prebuilt pieces ---------- */
const lib = { side: [[], [], [], []], low: [[], [], [], []], pair: {}, cross: {}, item: {}, obst: {}, icon: {} }, ready = {}; let envs = [], clouds, parts, sky, line, home, heroes = [], foes = [], halo;
let total = 52, done = 0;
const tick = () => { $('bar').style.width = Math.min(100, ++done / total * 100) + '%'; $('load').setAttribute('aria-valuenow', Math.min(100, done / total * 100) | 0); return new Promise(r => setTimeout(r)); };

// Only the chosen character is downloaded. If its files cannot be reached, the built-in figure takes over.
async function getHero(i) {
  if (heroes[i]) return heroes[i]; let h; try { h = await loadHuman(i ? 'mbak' : 'mas'); } catch (e) { console.warn('Karakter detail gagal dimuat', e); h = makeRunner(i); }
  const t = h.torch = new THREE.Group(), c = new THREE.Mesh(new THREE.CylinderGeometry(.028, .02, .17, 10), new THREE.MeshBasicMaterial({ color: 0x15171a })), l = new THREE.Mesh(new THREE.CircleGeometry(.025, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5.4, 4.2) })); c.rotation.x = -Math.PI / 2; l.position.z = -.087; l.rotation.y = Math.PI; t.add(c, l); t.position.set(0, -.08, -.03); t.rotation.x = -.9; t.visible = !!M.night; h.bones.haR.add(t);
  return heroes[i] ??= h;
}
async function build() {
  let go; const lit = new Promise(r => { go = r; }), cast = loadRivals(lit), crowd = loadFolk(lit); // downloads while the street is being built
  await tick(); await makeMaterials(tick); go(); await Promise.race([Promise.all([document.fonts.load('40px "Lilita One"'), document.fonts.load('700 30px "Baloo 2"')]), new Promise(r => setTimeout(r, 2500))]).catch(() => { }); makeSigns(); await Promise.all([loadAds(), crowd]); await tick();
  setTimeOfDay(.2, null, M.id); clouds = new Clouds(renderer, U, LITE); clouds.bake(); parts = makeParticles(U, LITE, Q.dens, [ZONE[1] * CH, ZONE[2] * CH], pointH); parts.group.visible = !calm; scene.add(parts.group); sky = makeSky(); scene.add(sky); line = skyline(); line.traverse(m => { m.castShadow = false; }); scene.add(line);
  await tick();
  await getHero(who ? 1 : 0); await tick();
  foes = await cast; foes.forEach(f => scene.add(f.root)); await tick();
  lib.marks = laneMarks(); home = homeEnd(rng(9), Q.dens); home.position.z = -GOAL; await tick();
  const road = (m, w) => { const g = new THREE.PlaneGeometry(w, CH, 1, 1), u = g.attributes.uv, t = m === MAT.road ? 4 : 2; for (let i = 0; i < 4; i++) u.setXY(i, u.getX(i) * w / t, u.getY(i) * CH / t); g.rotateX(-Math.PI / 2); g.translate(0, 0, -CH / 2); return [g, m]; };
  lib.road = [road(MAT.road, 17.8), road(MAT.road, 9), road(MAT.roadK, 8.8)]; lib.road.push(lib.road[1]);
  const hc = document.createElement('canvas'); hc.width = hc.height = 128; const x = hc.getContext('2d'), g = x.createRadialGradient(64, 64, 20, 64, 64, 62); g.addColorStop(0, 'rgba(255,190,70,.22)'); g.addColorStop(.62, 'rgba(255,190,70,.3)'); g.addColorStop(.76, 'rgba(255,226,150,1)'); g.addColorStop(.86, 'rgba(255,170,40,.5)'); g.addColorStop(1, 'rgba(255,170,40,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const ht = new THREE.CanvasTexture(hc); halo = [new THREE.PlaneGeometry(1.25, 1.25).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ht, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(1.5, 1.2, .8) }), new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: ht, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(1.1, .8, .45) })];
  await document.fonts.ready; await pieces(M);
}

const F = [sideOffice, sidePasar, sideKampung, sideWarung], usable = (k, m) => k === m.mover || OBST[k].zones.some(z => m.zones.includes(z)) && (OBST[k].map ?? m.id) === m.id;
// A map is built the first time it is chosen, so the menu never waits for a map nobody plays.
async function pieces(m) {
  if (ready[m.id]) return; const fresh = Object.keys(ready).length ? [] : adSamples(), n = Q.dens < 1 ? 4 : 6;
  if (!LITE) {
    const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(), gd = new THREE.Mesh(new THREE.CircleGeometry(400, 24), new THREE.MeshBasicMaterial({ color: m.night ? 0x0b0d12 : 0x3a3028 })); gd.rotation.x = -Math.PI / 2; gd.position.y = -14; es.add(makeSky(), gd); const at = (t, d) => { setTimeOfDay(t, null, d); return pm.fromScene(es, .02, .1, 1000).texture; };
    lib.day ??= at(.2, 'sore'); lib.env ??= {}; lib.env[m.id] = Array.from({ length: 6 }, (_, i) => at(i / 5, m.id));
  } await tick();
  setFolk(LITE ? .1 : Q.dens < 1 ? .064 : .042); for (const z of new Set(m.zones)) if (!lib.side[z].length) for (let i = 0; i < n; i++) { lib.side[z].push(F[z](i, Q.dens)); lib.low[z].push(lowDetail(() => F[z](i, .3))); await tick(); }
  for (let i = -1; i < CHUNKS; i++) { const [z, a, b] = pairOf(i, m), k = [z, a, b].join(); if (lib.pair[k]) continue; fresh.push(...lib.pair[k] = [mergeSides(lib.side[z][a], lib.side[z][b]), mergeSides(lib.low[z][a], lib.low[z][b])]); await tick(); }
  for (const c of m.cross) if (!lib.cross[c]) fresh.push(lib.cross[c] = cross(c)); await tick();
  for (const o in OBST) if (!lib.obst[o] && usable(o, m)) { const g = lib.obst[o] = buildObst(o); if (LITE) { const b = new THREE.Box3().setFromObject(g), z = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), q = blob(z.x * 1.25, z.z * 1.15 + 1.1); q.position.x = c.x; q.position.z = c.z + .45; g.add(q); } fresh.push(g); } await tick();
  const add = [...m.food, ...m.trap].filter(i => !lib.item[i]); for (const i of add) fresh.push(lib.item[i] = buildItem(i)); setTimeOfDay(.2, null); icons(add); await tick();
  // upload everything once so no piece stutters on first sight
  resize(); const all = new THREE.Group(), had = home.parent; fresh.forEach((p, i) => { const c = p.clone(); c.position.set(0, 0, -5 - i); all.add(c); }); all.add(tag('GRATIS', '#0c4a3c', '#ffffff'), tag('AWAS!', '#b3201b', '#ffffff'), new THREE.Mesh(halo[0], halo[1]), new THREE.Mesh(halo[2], halo[3])); all.traverse(o => { o.frustumCulled = false; });
  for (const r of lib.road) { const q = new THREE.Mesh(...r); q.layers.set(1); q.receiveShadow = true; q.frustumCulled = false; all.add(q); } scene.add(all); if (!had) scene.add(home); setTimeOfDay(0, L, m.id); glowP.visible = !m.night; scene.environment = lib.env?.[m.id][0] ?? null; scene.updateMatrixWorld(); renderer.shadowMap.needsUpdate = true; if (Q.refl) mirror.render(scene, cam); U.uReflOn.value = Q.refl ? 1 : 0; if (LITE) { renderer.setRenderTarget(null); renderer.render(scene, cam); } else post.render(scene, cam, {}); scene.remove(all); ready[m.id] = 1; await tick();
}
// how many ticks pieces() will take, for the loading bar
const work = m => { if (ready[m.id]) return 0; const n = Q.dens < 1 ? 4 : 6, p = new Set; for (const z of new Set(m.zones)) if (!lib.side[z].length) for (let i = 0; i < n; i++) p.add('s' + z + i); for (let i = -1; i < CHUNKS; i++) { const k = pairOf(i, m, n).join(); if (!lib.pair[k]) p.add(k); } return p.size + 5; };

function icons(ids) { // the HUD pictures are renders of the real models
  const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(24, 1, .1, 10), N = 144, rt = new THREE.WebGLRenderTarget(N, N, { samples: 4, type: THREE.HalfFloatType }); c.position.set(.55, 1.05, 1.75); c.lookAt(0, 0, 0); s.environment = lib.day ?? null; s.environmentIntensity = 1.1;
  const d = new THREE.DirectionalLight(0xfff1d8, 3.2); d.position.set(-1, 2, 1.5); s.add(d, new THREE.HemisphereLight(0xffffff, 0xccaa88, 1.3)); const den = U.uFogDen.value, sc = U.uSunCol.value.clone(); U.uFogDen.value = 0; U.uSunCol.value.setRGB(.6, .5, .4);
  const px = new Uint16Array(N * N * 4), cv = document.createElement('canvas'); cv.width = cv.height = N; const x = cv.getContext('2d'), im = x.createImageData(N, N), h = THREE.DataUtils.fromHalfFloat;
  for (const id of ids) {
    const m = lib.item[id].clone(); s.add(m); renderer.setRenderTarget(rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(s, c); renderer.readRenderTargetPixels(rt, 0, 0, N, N, px); s.remove(m);
    for (let y = 0; y < N; y++) for (let X = 0; X < N; X++) { const a = (y * N + X) * 4, b = ((N - 1 - y) * N + X) * 4, al = clamp(h(px[a + 3])); for (let q = 0; q < 3; q++) { const v = clamp(h(px[a + q]) / Math.max(al, .001)); im.data[b + q] = 255 * (v <= .0031 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055); } im.data[b + 3] = al * 255; }
    x.putImageData(im, 0, 0); lib.icon[id] = cv.toDataURL('image/png');
  }
  U.uFogDen.value = den; U.uSunCol.value.copy(sc); renderer.setRenderTarget(null); rt.dispose();
}

/* ---------- street streaming ---------- */
const chunks = new Map(), segOf = i => i >= ZONE[2] ? 2 : i >= ZONE[1] ? 1 : 0, zoneOf = (i, m = M) => m.zones[segOf(i)];
const pairOf = (i, m = M, n = lib.side[zoneOf(i, m)].length) => { const z = zoneOf(i, m), pk = k => { const v = (k + n * 9) % n; return z === 2 && v === 2 ? 1 : v; }; return [z, z === 2 && i % 7 === 6 ? 2 : pk(i * 5 + 1), pk(i * 7 + 3)]; };
function chunk(i) {
  const g = new THREE.Group(), key = pairOf(i), z = key[0], [full, low] = lib.pair[key.join()].map(p => p.clone());
  full.traverse(o => { o.layers.set(2); o.castShadow = false; }); low.traverse(o => o.layers.set(3)); g.userData = { full, low, far: null }; const m = new THREE.Mesh(...lib.road[z]); m.layers.set(1); m.receiveShadow = true; g.add(full, low, m); if (z !== 2) g.add(lib.marks.clone());
  const c = M.over(i); if (c) g.add(lib.cross[c].clone()); const ad = adsAt(i, z, M.id, c); if (ad) { g.add(ad); g.userData.ad = ad.userData.ad; } g.position.z = -i * CH; scene.add(g); g.updateMatrixWorld(true); g.updateMatrixWorld = () => { }; chunks.set(i, g); // the street never moves
}
function stream(dist) { const a = Math.floor(dist / CH), lo = a - 1, hi = Math.min(CHUNKS - 1, a + Q.ahead); for (const [i, g] of chunks) if (i < lo || i > hi) { scene.remove(g); chunks.delete(i); } for (let i = lo; i <= hi; i++) if (!chunks.has(i)) chunk(i); for (const [i, g] of chunks) { const u = g.userData, far = i > a + (LITE ? 0 : Q.dens < 1 ? 1 : 2); if (far !== u.far) { u.far = far; u.full.visible = !far; u.low.traverse(o => { far ? o.layers.enable(2) : o.layers.disable(2); if (o.isMesh) { o.userData.cs ??= o.castShadow; o.castShadow = o.userData.cs && (!far || !!o.material.emissiveMap); } }); } } home.visible = dist > GOAL - Q.ahead * CH - 20; }

/* ---------- game state ---------- */
let swapping = false, st = 'load', who = store.get('who', 0), sound = store.get('sound', true), S = null, hero, tCam = 0, clock = 0, night = 0;
const pTarget = newPose(), pTmp = newPose(), look = new THREE.Vector3(), camP = new THREE.Vector3(), tmpV = new THREE.Vector3();
const items = new Set(), obst = new Set(), debris = [];

const priceOf = id => ITEMS.find(i => i.id === id).price;
function newOrder(n) {
  const R = S.R, ids = M.food.filter(i => !S.order?.some(o => o.id === i)).sort(() => R() - .5).slice(0, 3); S.order = ids.map((id, i) => ({ id, need: [2, 2, 1][i] + (n > 1 && i === 2 ? 1 : 0), got: 0 }));
  S.orderN = n; S.budget = S.money = Math.ceil(S.order.reduce((a, o) => a + o.need * priceOf(o.id), 0) * SLACK); drawOrder(true);
}
const wanted = id => S?.order?.find(o => o.id === id && o.got < o.need);

function reset() {
  for (const s of [items, obst]) { for (const o of s) { scene.remove(o.g); if (o.t) scene.remove(o.t); } s.clear(); } for (const d of debris) scene.remove(d.g); debris.length = 0; for (const [, g] of chunks) scene.remove(g); chunks.clear();
  S = { R: rng(Date.now() & 0xffffff), dist: 0, x: 0, lane: 0, y: 0, vy: 0, ground: 0, speed: 0, time: LIMIT, phase: 0, slide: 0, stun: 0, spin: 0, safe: 0, roll: 0, air: 0, next: 46, nextO: 0, block: [-1, -1, -1], n: { list: 0, off: 0, hot: 0, trap: 0, order: 0, change: 0 }, bag: 0, nextHot: 330, streak: 0, lost: 0, land: 0, hitFx: 0, endT: 0, blockTruck: 0, last: 11 };
  runStart(); shuffleAds(); resetRivals(foes); newOrder(0); stream(0); drawScore();
}
const addObj = (set, o, src) => { o.g = src.clone(); o.g.position.set(o.lane * LANE, o.y ?? 0, -o.z); scene.add(o.g); set.add(o); return set === obst ? dress(o, M.id) : o; };
// price tags are small textures, made once per label
const tags = {}; function tag(text, bg, fg) {
  const k = text + bg; if (!tags[k]) { const c = document.createElement('canvas'); c.width = 256; c.height = 96; const x = c.getContext('2d'); x.fillStyle = bg; x.beginPath(); x.roundRect(4, 4, 248, 88, 14); x.fill(); x.lineWidth = 6; x.strokeStyle = fg; x.stroke(); x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; let f = 62; do { x.font = `400 ${f}px "Lilita One",Impact,sans-serif`; f -= 2; } while (x.measureText(text).width > 220); x.fillText(text, 128, 51); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; tags[k] = new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, color: new THREE.Color(1.25, 1.25, 1.25) }); }
  const s = new THREE.Sprite(tags[k]); s.scale.set(1.0, .375, 1); s.layers.set(1); s.renderOrder = 6; return s;
}
function putItem(id, lane, z, y = 0, o2 = {}) {
  const it = ITEMS.find(i => i.id === id), R = S.R(), free = o2.free, price = it.trap || free ? 0 : o2.hot ? Math.ceil(it.price / 2) : Math.max(1, Math.round(it.price * (R < .22 ? .6 : R > .8 ? 1.5 : 1)));
  const o = addObj(items, { id, lane, z, y: y + .95, ph: Math.random() * 6, trap: it.trap, price, ...o2 }, lib.item[id]); o.g.scale.setScalar(o2.hot ? 1.75 : 1.22);
  if (!it.trap) { o.t = o2.hot ? tag('SISA 1', '#b3201b', '#fff6df') : free ? tag('GRATIS', '#0c4a3c', '#ffffff') : price < it.price ? tag(`${price} ribu`, '#ffc02e', '#2a1c12') : price > it.price ? tag(`${price} ribu`, '#2a1c12', '#ffb0a0') : tag(`${price} ribu`, '#fff6df', '#2a1c12'); if (o2.hot) o.t.scale.set(1.7, .64, 1); scene.add(o.t); } o.a = new THREE.Mesh(halo[0], halo[1]); o.a.position.y = -.68; o.b = new THREE.Mesh(halo[2], halo[3]); o.b.position.z = -.25; o.a.layers.set(1); o.b.layers.set(1); o.g.add(o.a, o.b); return o;
}
function dropItem(o) { scene.remove(o.g); if (o.t) scene.remove(o.t); items.delete(o); }
function pick() { const R = S.R, t = R(); if (t < .2) return M.trap[R() * 3 | 0]; if (t < .62) { const w = S.order.filter(o => o.got < o.need); if (w.length) return w[R() * w.length | 0].id; } return M.food[R() * 8 | 0]; }

// Every row leaves at least one lane that can be passed; trucks reserve their lane.
function spawnRow(z) {
  const R = S.R, seg = segOf(z / CH | 0), zn = M.zones[seg], hard = clamp(z / GOAL), lanes = [-1, 0, 1].sort(() => R() - .5), free = l => S.block[l + 1] < z, gap = pace(z) * lerp(1.8, 1.34, hard); // rows sit a fixed time apart, not a fixed distance
  if (z > GOAL - 60) return z + 1e9;
  if (z > S.nextHot && z < GOAL - 160) { // one last portion, and everybody wants it
    S.nextHot = z + 330; const w = S.order.filter(o => o.got < o.need), id = (w[0] ?? S.order[0]).id, l = R() * 3 - 1 | 0; if (S.block.every(b => b < z)) { const pull = foes.map(() => -5 + R() * 7.5); pull[R() * 4 | 0] = 1.5 + R() * 2; putItem(id, l, z + 14, 0, { hot: 1, pull }); return z + 14 + gap * .7; }
  }
  const av = lanes.filter(free), types = Object.keys(OBST).filter(k => OBST[k].zones.includes(zn) && k !== 'truk' && usable(k, M)); let used = [];
  if (av.length === 3 && R() < .16 && OBST.truk.zones.includes(zn) && z < GOAL - 200) { const l = av[0], c = z + 9; addObj(obst, { id: 'truk', lane: l, z: c }, lib.obst.truk); S.block[l + 1] = c + 14; const p = pick(); for (let i = 0; i < 4; i++) putItem(i === 3 ? pick() : p, l, c - 1.5 + i * 2.6, 1.75); used = [l]; }
  else if (av.length === 3 && R() < .16 && z > 160) { const l = av[0]; addObj(obst, { id: M.mover, lane: l, z, meet: z }, lib.obst[M.mover]); S.block[l + 1] = z + gap * 2.4; used = [l]; }
  else {
    const n = Math.min(av.length, R() < .3 + hard * .3 ? 3 : R() < .7 ? 2 : 1); let open = av.length < 3 || n < 3;
    for (let i = 0; i < n; i++) { let id = types[R() * types.length | 0]; const soft = OBST[id].h || OBST[id].slide; if (i === n - 1 && !open && !soft) { id = types.filter(t => OBST[t].h || OBST[t].slide)[R() * 2 | 0]; } if (OBST[id].h || OBST[id].slide) open = true; const l = av[i]; addObj(obst, { id, lane: l, z }, lib.obst[id]); used.push(l); if (OBST[id].h && R() < .5) putItem(pick(), l, z, 1.35); }
  }
  // choices of takjil between obstacle rows
  const m = z + gap * .5, k = R() < .72 ? 3 : 2; [-1, 0, 1].sort(() => R() - .5).slice(0, k).forEach(l => { if (S.block[l + 1] > m) return; const id = pick(), free = seg === 0 && R() < .25 ? { free: 1 } : {}; putItem(id, l, m, 0, free); if (seg === 1 && R() < .55 || R() < .2) putItem(id, l, m + 2.4); });
  return z + gap;
}

/* ---------- first run: five short lessons ---------- */
// The street stops in front of each lesson until the player makes the right move. Time and rivals wait until the end.
let tut = null; const KEYS = touch ? { left: 'Usap ke kiri', right: 'Usap ke kanan', up: 'Usap ke atas', down: 'Usap ke bawah', side: 'Usap ke kiri atau kanan' } : { left: 'Tekan panah kiri', right: 'Tekan panah kanan', up: 'Tekan panah atas', down: 'Tekan panah bawah', side: 'Tekan panah kiri atau kanan' };
const LESSON = [
  { z: 34, gap: 10, does: 'side', text: 'Ada angkot di depan. Pindah jalur biar ga nabrak.', put: z => addObj(obst, { id: 'angkot', lane: 0, z }, lib.obst.angkot) },
  { z: 60, gap: 4.2, does: 'up', text: 'Rintangan rendah dilompati.', put: z => { for (const l of [-1, 0, 1]) addObj(obst, { id: 'barrier', lane: l, z }, lib.obst.barrier); } },
  { z: 84, gap: 4.2, does: 'down', text: 'Spanduk dilewati dari bawah.', put: z => { for (const l of [-1, 0, 1]) addObj(obst, { id: 'spanduk', lane: l, z }, lib.obst.spanduk); } },
  { z: 108, gap: 9, does: 'food', text: 'Yang bercahaya kuning itu pesanan di nota. Ambil itu dulu, uangnya terbatas.', put: (z, l) => putItem(S.order[0].id, l, z) },
  { z: 128, gap: 0, does: 'foe', text: 'Senggol Pak Sarung. Belanjaannya jatuh, dan jadi gratis buat lu.', put: () => { } },
];
const needLesson = again => M === MAPS.sore && !store.get('latih', false) && (again === true || !store.get('menang', false));
function teachStart() { tut = { i: -1, hold: false, lane: 0 }; S.next = 1e9; for (const f of foes) f.d = -90; teachNext(); }
function teachNext() {
  tut.hold = false; $('tip').hidden = true; $('nota').classList.remove('look'); const l = LESSON[++tut.i]; if (!l) return teachEnd(true);
  tut.lane = l.does === 'food' ? (S.lane > 0 ? 0 : S.lane + 1) : S.lane > 0 ? 0 : S.lane + 1; l.put(l.z, tut.lane);
}
function teachEnd(done) {
  tut = null; $('tip').hidden = true; $('nota').classList.remove('look'); store.set('latih', true);
  foes.forEach((f, i) => { if (f.d < S.dist - 24) { f.d = S.dist - 9 - i * 4; f.lane = [0, 1, -1, 0][i]; f.x = f.lane * LANE; } f.v = S.speed; f.cool = 8 + i * 3; });
  if (!done) for (const o of [...obst]) { scene.remove(o.g); obst.delete(o); }
  S.next = S.dist + 48; S.block = [-1, -1, -1]; S.time = LIMIT; clearTimeout(sayT); setTimeout(() => { if (st === 'run') say('Waktunya jalan! Pulang sebelum maghrib', 'good'); }, done ? 1500 : 0);
}
const wants = () => { const d = LESSON[tut.i].does; return d === 'food' || d === 'foe' ? (tut.lane > S.lane ? 'right' : 'left') : d; };
function teach(dt) {
  const l = LESSON[tut.i], left = l.z - l.gap - S.dist;
  if (l.does === 'foe') { const f = foes[0]; f.lane = tut.lane; f.x = f.lane * LANE; f.y = f.vy = 0; f.stun = f.firm = f.slide = 0; f.n = Math.max(f.n, 2); f.v = tut.hold ? 0 : S.speed; f.d = S.dist + 1.55 - Math.max(0, left) * .8; }
  if (l.does === 'food' && S.lane === tut.lane) { if (S.dist > l.z + 1) teachNext(); return false; }
  if (tut.hold || left > 0) return tut.hold;
  const w = wants(); tut.hold = true; S.stun = S.slide = S.spin = 0; $('tipkey').textContent = KEYS[w]; $('tiptext').textContent = l.text; $('tipno').textContent = `Latihan ${tut.i + 1} dari ${LESSON.length}`; $('tip').dataset.dir = w; $('tip').hidden = false; $('say').className = ''; if (l.does === 'food') $('nota').classList.add('look'); play('tick'); return true;
}
// During a lesson only the move being taught does anything.
function lessonMove(k) {
  if (!tut) return true; const w = wants(), side = k === 'left' || k === 'right'; if (!tut.hold || !(w === 'side' ? side : w === k)) return false;
  const d = LESSON[tut.i].does; if (d === 'side' && Math.abs(S.lane + (k === 'left' ? -1 : 1)) > 1) return false;
  if (d === 'food') { tut.hold = false; $('tip').hidden = true; } else setTimeout(() => tut && teachNext()); return true;
}

/* ---------- controls ---------- */
const act = {
  left: () => lessonMove('left') && shift(-1), right: () => lessonMove('right') && shift(1),
  up() { if (st !== 'run' || S.stun > .45 || !lessonMove('up')) return; if (S.y <= S.ground + .05 || S.air < .09) { S.vy = 9.4; S.y = Math.max(S.y, S.ground) + .02; S.slide = 0; S.air = 1; play('jump'); } else S.buf = .16; },
  down() { if (st !== 'run' || S.stun > .45 || !lessonMove('down')) return; if (S.y > S.ground + .1) S.vy = -17; S.slide = .78; play('slide'); if (S.y <= S.ground + .1) parts.puff(S.x, S.y, -S.dist - .5, 7, clock, S.speed * .4); }
};
function shift(d) { if (st !== 'run') return; const l = clamp(S.lane + d, -1, 1); if (l === S.lane) return; S.prev = S.lane; S.lane = l; play('lane'); const r = foes.find(f => f.lane === l && f.stun <= 0 && f.firm <= 0 && Math.abs(f.d - S.dist) < 1.7 && Math.abs(f.y - S.y) < 1); if (r) knock(r); }
addEventListener('keydown', e => {
  const k = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', Space: 'up', ArrowDown: 'down', KeyS: 'down' }[e.code]; if (e.code === 'Escape' || e.code === 'KeyP') { if (st === 'run') pause(); else if (st === 'pause') resume(); return; } if (k && st === 'run') { e.preventDefault(); if (!e.repeat) act[k](); }
});
let sw = null; const cv = $('cv'); cv.addEventListener('pointerdown', e => { sw = { x: e.clientX, y: e.clientY }; try { cv.setPointerCapture(e.pointerId); } catch { } });
cv.addEventListener('pointermove', e => { if (!sw) return; const x = e.clientX - sw.x, y = e.clientY - sw.y; if (Math.max(Math.abs(x), Math.abs(y)) < 26) return; Math.abs(x) > Math.abs(y) ? act[x > 0 ? 'right' : 'left']() : act[y > 0 ? 'down' : 'up'](); sw = null; }); for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, () => sw = null);

/* ---------- HUD ---------- */
const itemName = id => ITEMS.find(i => i.id === id).name, score = () => { const n = S.n; return ['list', 'off', 'hot', 'trap', 'order', 'change'].reduce((a, k) => a + n[k] * PTS[k], 0); };
const rank = () => 1 + foes.filter(f => f.n > S.bag).length;
function drawOrder(fresh) {
  $('ordername').textContent = M.orders[S.orderN % 5]; $('orderlist').replaceChildren(...S.order.map(o => { const li = document.createElement('li'), im = new Image(44, 44), nm = document.createElement('span'), q = document.createElement('b'); im.src = lib.icon[o.id]; im.alt = ''; nm.textContent = itemName(o.id); q.textContent = `${o.got}/${o.need}`; li.append(im, nm, q); li.className = o.got >= o.need ? 'ok' : ''; return li; }));
  $('money').textContent = rp(S.money).replace('Rp0.000', 'Rp0'); $('purse').style.width = clamp(S.money / S.budget) * 100 + '%'; const left = S.order.reduce((a, o) => a + (o.need - o.got) * priceOf(o.id), 0); $('cash').classList.toggle('tight', S.money < left);
  if (fresh) { $('nota').classList.remove('new'); void $('nota').offsetWidth; $('nota').classList.add('new'); }
}
const drawScore = () => { $('score').textContent = score().toLocaleString('id-ID'); $('rank').textContent = `Juara ${rank()} dari 5`; };
let sayT; function say(t, cls = '') { const e = $('say'); e.textContent = t; e.className = 'on ' + cls; clearTimeout(sayT); sayT = setTimeout(() => e.className = '', 1300); }
const mmss = t => { t = Math.max(0, Math.ceil(t)); return `${t / 60 | 0}:${String(t % 60).padStart(2, '0')}`; };
let hudT = '', hereP = ''; function drawHud() { const t = mmss(S.time); if (t !== hudT) { hudT = t; $('time').textContent = t; $('clock').classList.toggle('low', S.time < 20); if (S.time < 10.5 && S.time > .5 && st === 'run') play('tick'); } const p = (clamp(S.dist / GOAL) * 100).toFixed(1); if (p !== hereP) $('here').style.left = (hereP = p) + '%'; }

/* ---------- collisions ---------- */
function take(o) {
  const w = wanted(o.id), it = ITEMS.find(i => i.id === o.id);
  if (o.price > S.money) { if (!o.nope) { o.nope = 1; play('bad'); say(`Uang kurang ${rp(o.price - S.money)}, ${it.name} ga kebeli`, 'bad'); shake('cash'); } return; }
  dropItem(o); burst(o.g.position, it.trap ? 0x8a8f94 : w ? 0xffc04a : 0xf6ead0, w ? 12 : 6); S.money -= o.price; const cost = o.free ? 'gratis' : rp(o.price);
  if (it.trap) { S.n.trap++; S.streak = 0; play('bad'); say(`${it.name}, ${M.wrong}! ${PTS.trap}`, 'bad'); drawScore(); return; }
  S.bag++; if (o.hot) S.n.hot++;
  if (w) { w.got++; S.n.list++; S.streak++; play('good', S.streak); } else { S.n.off++; play('meh'); }
  if (S.order.every(q => q.got >= q.need)) { S.n.order++; S.n.change += S.money; play('full'); say(`Nota lengkap! +${PTS.order}, kembalian ${S.money ? rp(S.money) : 'pas'}`, 'good'); newOrder(S.orderN + 1); }
  else { say(o.hot ? `Dapat yang terakhir! +${PTS.hot}` : w ? `${it.name} ${cost}, +${PTS.list}` : `${it.name} ${cost}, di luar nota +${PTS.off}`, o.hot || w ? 'good' : ''); drawOrder(); broke(); }
  drawScore();
}
// a note is lost once not even a discounted portion is affordable
function broke() { const need = S.order.filter(o => o.got < o.need); if (Math.min(...need.map(o => Math.round(priceOf(o.id) * .6))) <= S.money) return; S.lost++; play('bad'); say('Uang habis, nota ini gagal. Nota baru datang!', 'bad'); newOrder(S.orderN + 1); }
const shake = id => { const e = $(id); e.classList.remove('shake'); void e.offsetWidth; e.classList.add('shake'); };

/* ---------- the war: rivals grab, get shoved and shove back ---------- */
function foeTake(r, o) {
  const near = o.z - S.dist; dropItem(o); burst(o.g.position, 0xf6ead0, 5); r.n += o.hot ? 3 : 1; drawScore();
  if (o.hot) { play('bad'); say(`Keduluan ${r.name}! Yang terakhir diambil`, 'bad'); } else if (near > -2 && near < 14 && wanted(o.id) && clock > (S.quiet ?? 0)) { S.quiet = clock + 3; play('meh'); say(`Keduluan ${r.name}!`); }
}
function knock(r) {
  r.stun = 1.3; r.spin = calm ? 0 : Math.PI * 2; r.tilt = (S.prev - S.lane) * .5; r.firm = 9; r.tele = 0; r.cool = Math.min(r.cool, 3.5); r.v = 4; r.d = Math.min(r.d, S.dist - .7); const l = r.lane + (S.lane - S.prev); if (Math.abs(l) <= 1 && !blocked(obst, l, r.d)) r.lane = l; play('hit'); burst(r.root.position.clone().setY(1.2), 0xffc04a, 14); if (r.v > 0) r.slide = 0;
  if (r.n > 0) { r.n--; const w = S.order.filter(o => o.got < o.need); let z = S.dist + S.speed * .8 + 3; for (let i = 0; i < 4 && [...obst].some(o => o.lane === S.lane && Math.abs(o.z - z) < OBST[o.id].d + 2); i++) z += 4; const o = putItem(S.R() < .75 ? w[S.R() * w.length | 0].id : pickFood(), S.lane, z, 0, { free: 1 }); o.mine = 1; say(`${r.name} oleng, ${M.word}nya jatuh!`, 'good'); } else say(`${r.name} oleng!`, 'good'); drawScore();
}
const pickFood = () => M.food[S.R() * 8 | 0];
function shoved(r) {
  const dir = Math.sign(S.lane - r.lane), l = S.lane + dir; play('hit'); S.hitFx = .45; S.speed *= .75; S.streak = 0; r.v += 1;
  if (Math.abs(l) <= 1 && !blocked(obst, l, S.dist + 1, 3)) { S.prev = S.lane; S.lane = l; say(`Disenggol ${r.name}!`, 'bad'); } else if (S.bag > 0) { S.bag--; r.n++; say(`${r.name} nyomot satu ${M.word} dari kresek!`, 'bad'); } drawScore();
}
function hit(o) {
  const t = OBST[o.id]; S.stun = 1; S.spin = calm ? 0 : Math.PI * 4; S.safe = 2.1; S.time -= HIT_COST; S.speed = 3.5; S.streak = 0; S.hitFx = 1; S.slide = 0; play('hit'); parts.puff(S.x, S.y, -S.dist, 14, clock, 1.5); if (t.move) play(t.call ?? 'horn');
  let lost = 0; for (const q of S.order) while (q.got > 0 && lost < 1) { q.got--; S.n.list--; S.bag--; S.money = Math.min(S.budget, S.money + Math.ceil(priceOf(q.id) / 2)); lost++; const g = lib.item[q.id].clone(); g.position.set(S.x, S.y + 1.1, -S.dist); fling(g, 1); }
  if (t.h || t.slide) { obst.delete(o); fling(o.g, 2.2); }
  else if (t.plat) S.lane = S.prev !== undefined && S.prev !== S.lane ? S.prev : S.lane || 1;
  else if (!t.move) { // heavy obstacle: bounce back, then step into the nearest passable lane
    o.dead = true; S.dist = Math.min(S.dist, o.z - t.d - .9); const near = l => [...obst].filter(q => q !== o && q.lane === l && Math.abs(q.z - S.dist) < OBST[q.id].d + 5), soft = q => OBST[q.id].h || OBST[q.id].slide;
    const l = [-1, 0, 1].filter(l => l !== S.lane && near(l).every(soft)).sort((a, b) => Math.abs(a - S.lane) - Math.abs(b - S.lane))[0];
    if (l !== undefined) { for (const q of near(l)) { obst.delete(q); fling(q.g, 1.6); } S.lane = l; }
  }
  say(lost ? `Jatuh! Ada ${M.word} tumpah, waktu -${HIT_COST} detik` : `Jatuh! Waktu -${HIT_COST} detik`, 'bad'); drawOrder(); drawScore();
}
function fling(g, p) { if (!g.parent) scene.add(g); debris.push({ g, v: new THREE.Vector3((Math.random() - .5) * 5 * p, 4 + Math.random() * 3 * p, -5 * p - Math.random() * 6), w: new THREE.Vector3(Math.random() - .5, Math.random() - .5, Math.random() - .5).multiplyScalar(9), t: 1.8 }); }
// Sparks move in the vertex shader. Each instance matrix only stores velocity, birth time and origin, so a burst is one upload.
const PN = 160, SPARK = .55, pm = new THREE.InstancedMesh(new THREE.BoxGeometry(.05, .05, .05), new THREE.MeshBasicMaterial(), PN); let pi = 0, sparkEnd = 0;
pm.material.onBeforeCompile = sh => { sh.uniforms.uTime = U.uTime; sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <project_vertex>', `float age=uTime-instanceMatrix[0].w,k=max(0.,${SPARK}-age)*2.;vec4 mvPosition=viewMatrix*vec4(instanceMatrix[3].xyz+instanceMatrix[0].xyz*age-vec3(0.,4.5*age*age,0.)+position*k,1.);gl_Position=projectionMatrix*mvPosition;`); };
pm.frustumCulled = false; for (let i = 0; i < PN; i++) { pm.setColorAt(i, new THREE.Color(1, 1, 1)); pm.instanceMatrix.array[i * 16 + 3] = -99; } pm.layers.set(1); scene.add(pm);
function burst(p, col, n) { const c = new THREE.Color(col).multiplyScalar(2.4), a = pm.instanceMatrix.array; for (let i = 0; i < n; i++) { const o = pi * 16; a[o] = (Math.random() - .5) * 5; a[o + 1] = Math.random() * 5; a[o + 2] = (Math.random() - .8) * 14; a[o + 3] = clock; a[o + 12] = p.x; a[o + 13] = p.y; a[o + 14] = p.z; pm.setColorAt(pi, c); pi = (pi + 1) % PN; } pm.instanceMatrix.needsUpdate = pm.instanceColor.needsUpdate = pm.visible = true; sparkEnd = clock + SPARK; }

/* ---------- update ---------- */
const platAt = (x, d) => { let h = 0; for (const o of obst) if (OBST[o.id].plat && Math.abs(o.g.position.x - x) < 1.15) h = Math.max(h, platH(o.z - d)); return h; };
function run(dt) {
  const s = S; if (tut && teach(dt)) return; if (!tut) s.time -= dt; const top = tut ? 10.5 : Math.min(pace(s.dist), 13 + Math.max(0, GOAL - s.dist) * .25); tempo(tut ? 0 : clamp((s.speed - 13) / 14)); s.speed += clamp(top - s.speed, -30 * dt, (s.stun > 0 ? 1 : 9) * dt); s.stun -= dt; s.safe -= dt; s.slide -= dt; s.dist += s.speed * dt;
  const px = s.x; s.x += (s.lane * LANE - s.x) * (1 - Math.exp(-13 * dt)); s.roll = lerp(s.roll, clamp((s.x - px) / dt * -.035, -.32, .32), 1 - Math.exp(-12 * dt));
  const g = platAt(s.x, s.dist); if (s.y <= s.ground + .03 && s.vy <= 0 && g > s.ground - .4 && g - s.y < .75) { s.y = g; s.vy = 0; } s.ground = g > s.y + .75 ? 0 : g;
  if (s.y > s.ground + .001 || s.vy > 0) { s.vy -= 27 * dt; s.y += s.vy * dt; s.air += dt; if (s.y <= s.ground) { s.y = s.ground; s.vy = 0; if (s.air > .25) parts.puff(s.x, s.y, -s.dist, 6, clock, s.speed * .35); s.air = 0; s.land = 1; play('step'); if (s.buf > 0) { s.buf = 0; act.up(); } } } else s.air = 0; s.buf = (s.buf ?? 0) - dt;
  while (s.next < s.dist + (Q.ahead > 5 ? 190 : 130)) s.next = spawnRow(s.next); stream(s.dist);
  const slide = s.slide > 0 && s.y < s.ground + .3, sweep = Math.max(0, s.speed * dt * .5 - .5); // slow frames at full speed must not skip thin things
  for (const o of obst) {
    const t = OBST[o.id]; if (t.move) { const d = o.meet - s.dist; o.z = o.meet + d * t.move; o.g.position.z = -o.z; if (t.call) o.g.position.y = Math.abs(Math.sin(clock * 8)) * .05; if (!o.hk && d < s.speed * 2.5) { o.hk = 1; play(t.call ?? 'horn'); } } if (o.z < s.dist - 16) { scene.remove(o.g); obst.delete(o); continue; }
    if (s.safe > 0 || o.dead) continue; const dz = Math.max(0, Math.abs(o.z - s.dist) - sweep), dx = Math.abs(o.lane * LANE - s.x);
    if (t.plat) { const lz = o.z - s.dist; if (dx < 1.45 && lz < 3 && lz > -8 && s.y < 1) hit(o); continue; }
    if (dz > t.d + .25 || dx > 1.2) continue; const y = s.y; if (t.h ? y < t.h - .28 : t.slide ? !slide : y < (t.top ?? 9)) { hit(o); break; }
  }
  if (!tut) updateRivals(foes, dt, { s, items, obst, top, goal: GOAL, take: foeTake, shove: shoved, warn: () => play('tick') });
  for (const o of items) if (o.hot && !o.told && o.z - s.dist < Math.max(62, s.speed * 3.4)) { o.told = 1; play('horn'); say(`Sisa 1 ${itemName(o.id)}! Rebut!`, 'war'); }
  for (const o of items) { if (o.z < s.dist - 5) { dropItem(o); continue; } if (Math.abs(o.z - s.dist) < .95 + sweep && Math.abs(o.lane * LANE - s.x) < 1.05 && Math.abs(o.y - .1 - (s.y + (slide ? .45 : .95))) < 1.15) take(o); }
  const z = segOf(s.dist / CH | 0); if (z !== s.zone) { if (s.zone !== undefined) say(M.enter[z]); s.zone = z; }
  tally(s.dist, M.id, chunks, CH, obst);
  if (s.dist >= GOAL - 7) finish(true); else if (s.time <= 0) { s.time = 0; finish(false); }
}
function animate(dt) {
  const s = S, h = hero, k = 1 - Math.exp(-dt * 16); s.spin = rollStep(s.spin, s.y > s.ground + .1 || s.slide > 0 ? dt * 2 : dt); if (st === 'menu') POSE.idle(pTarget, clock);
  else if (st === 'end') s.arrived ? (s.speed > 1 ? POSE.run(pTarget, s.phase, .7, h.w) : POSE.cheer(pTarget, clock)) : s.speed > 1 ? POSE.run(pTarget, s.phase, .6, h.w) : POSE.idle(pTarget, clock);
  else if (s.spin > .55) POSE.tuck(pTarget, clock); else if (s.stun > .15 && s.spin <= 0) POSE.fall(pTarget, clock); else if (s.slide > 0 && s.y < s.ground + .5) POSE.slide(pTarget); else if (s.y > s.ground + .12) POSE.jump(pTarget, s.vy / 9); else POSE.run(pTarget, s.phase, 1, h.w);
  const o = s.phase; s.phase += dt * stride(s.speed) * (s.speed > .3 ? 1 : 0); if (Math.floor(o / Math.PI) !== Math.floor(s.phase / Math.PI) && s.y <= s.ground + .02 && s.slide <= 0 && s.speed > 2) play('step');
  const running = pTarget && st === 'run' && s.stun <= .15 && s.spin <= 0 && s.slide <= 0 && s.y <= s.ground + .12; s.blend = running ? Math.min(1, (s.blend ?? 0) + dt * 6) : 0; mixPose(h.pose, pTarget, running ? Math.max(k, s.blend) : k); if (h.human) poseHuman(h, s.roll, s.speed > 1 && (running || st === 'end'), s.phase, dt, s.speed); else applyPose(h, h.pose, s.roll);
  h.root.position.set(s.x, s.y, -s.dist); h.root.rotation.y = s.roll * .9 + (st === 'menu' ? -.5 : 0); if (s.spin > 0) { rollBody(h, s.spin, .22, s.y); if (h.human) hangBag(h, s.phase); } const b = clamp((s.n.list + s.n.off) / 14); h.bag.scale.setScalar(lerp(h.bag.scale.x, s.n.list + s.n.off ? .75 + b * .75 : .001, k)); if (!h.human) h.bag.rotation.set(-h.bones.faL.rotation.x - h.bones.uaL.rotation.x + Math.sin(s.phase) * .3, 0, 0);
  h.root.visible = !(st === 'run' && s.safe > 0 && s.stun <= 0 && s.spin <= 0 && (clock * 14 | 0) % 2);
}
// The part of the screen a panel leaves free: beside it on wide screens, above it on tall ones.
const view = { x: 0, y: 0 };
function freeArea(panel) {
  const w = innerWidth, h = innerHeight, b = panel.getBoundingClientRect(); if (!b.width) return { x: w / 2, y: h / 2, w, h };
  return w - b.right > w * .3 ? { x: (b.right + w) / 2, y: h / 2, w: w - b.right, h } : { x: w / 2, y: b.top / 2, w, h: Math.max(b.top, 90) };
}
const wide = () => clamp((innerWidth / innerHeight - .55) / 1.1);
function camera(dt) {
  const s = S, w = wide(), z = -s.dist, sh = calm ? 0 : s.hitFx * .22, sp = clamp((s.speed - 11) / 16);
  let ox = 0, oy = 0;
  if (st === 'menu') {
    const a = calm ? .16 : .16 + Math.sin(clock * .16) * .07, f = freeArea($('menu').firstElementChild), d = 5.1, part = Math.min(f.h * .8, f.w * 1.5) / innerHeight;
    look.set(0, .9, z); tmpV.set(Math.sin(a) * d, 1.0, z + Math.cos(a) * d); cam.fov = clamp(2 * Math.atan(1.8 / part / 2 / d) * 180 / Math.PI, 24, 82); ox = innerWidth / 2 - f.x; oy = innerHeight / 2 - f.y;
  }
  else if (st === 'end' && s.arrived) { const t = smooth(0, 3, s.endT); tmpV.set(s.x + lerp(0, 1.5, t), lerp(3.2, 1.9, t), z + lerp(5.4, 4.4, t)); look.set(lerp(s.x, .2, t), 1.5, z - 6); cam.fov = lerp(62, innerWidth < innerHeight ? 84 : 52, t); }
  else { tmpV.set(s.x * .74, 3.15 + s.y * .62 + lerp(.55, 0, w), z + lerp(6.0, 5.0, w)); look.set(s.x * .62, 1.35 + s.y * .5, z - 7.5); cam.fov = lerp(lerp(71, 61, w), lerp(86, 78, w), calm ? 0 : sp); }
  if (st === 'end' && s.shown) { const f = freeArea($('end').firstElementChild); ox = innerWidth / 2 - f.x; oy = innerHeight / 2 - f.y; }
  const vk = dt >= 1 ? 1 : 1 - Math.exp(-dt * 5); view.x += (ox - view.x) * vk; view.y += (oy - view.y) * vk; cam.setViewOffset(innerWidth, innerHeight, view.x, view.y, innerWidth, innerHeight);
  const k = tCam > 0 ? 1 - Math.exp(-dt * 4.2) : 1; tCam = Math.max(0, tCam - dt); s.cz ??= z; const move = z - s.cz; s.cz = z; camP.z += move; s.look ??= look.clone(); s.look.z += move; camP.lerp(tmpV, k === 1 ? 1 - Math.exp(-dt * 11) : k); s.look.lerp(look, k === 1 ? 1 - Math.exp(-dt * 13) : k);
  cam.position.copy(camP); cam.position.x += (Math.random() - .5) * sh; cam.position.y += (Math.random() - .5) * sh; cam.up.set(calm ? 0 : -s.roll * .11, 1, 0); cam.lookAt(s.look); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
}
function world(dt) {
  const s = S, t = st === 'menu' ? .06 : clamp(1 - s.time / LIMIT); night = setTimeOfDay(t, L, M.id); const e = envs[Math.round(t * 5)] ?? null; if (scene.environment !== e) scene.environment = e; scene.environmentIntensity = L.envI * .85;
  const d = tmpV.copy(U.uSunDir.value); d.y = Math.max(d.y, .1); d.normalize(); const gx = Math.round(s.x * .3 * 8) / 8, gz = Math.round((-s.dist - 24) * 2) / 2; sun.target.position.set(gx, 0, gz); sun.position.copy(sun.target.position).addScaledVector(d, 190); sun.target.updateMatrixWorld(); fill.intensity = lerp(.55, .28, night);
  clouds.tick(clock, dt); parts.tick(clock); sky.position.copy(cam.position); line.position.set(0, 0, -s.dist); glowP.position.set(s.x * .4, 4, -s.dist - 2); U.uTorch.value.set(s.x, s.y + 1.1, -s.dist); glowP.intensity = M.night ? 0 : night * 26 * (s.dist < ZONE[1] * CH ? .5 : 1);
  for (const o of items) { const on = o.hot || !!wanted(o.id); o.a.visible = o.b.visible = on; o.g.rotation.y = clock * 1.9 + o.ph; o.b.rotation.y = -o.g.rotation.y; o.b.position.set(0, 0, 0); o.g.position.y = o.y + Math.sin(clock * 3 + o.ph) * .07; if (o.t) { o.t.position.set(o.lane * LANE, o.y + (o.hot ? 1.35 : .82), -o.z); o.t.visible = o.z - s.dist < 48; } }
  for (let i = debris.length - 1; i >= 0; i--) { const q = debris[i]; q.t -= dt; q.v.y -= 20 * dt; q.g.position.addScaledVector(q.v, dt); if (q.g.position.y < .1) { q.g.position.y = .1; q.v.y *= -.4; q.v.multiplyScalar(.8); } q.g.rotation.x += q.w.x * dt; q.g.rotation.y += q.w.y * dt; q.g.rotation.z += q.w.z * dt; if (q.t < 0) { scene.remove(q.g); debris.splice(i, 1); } }
  if (LITE) blobs(s);
  if (clock > sparkEnd) pm.visible = false; s.hitFx = Math.max(0, s.hitFx - dt * 1.6);
}
// Soft contact shadows stand in for the shadow map on the lite path. The sun is ahead, so they stretch towards the camera.
let spots; function blob(w, d) {
  spots ??= (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 4, 32, 32, 31); g.addColorStop(0, 'rgba(0,0,0,.62)'); g.addColorStop(.55, 'rgba(0,0,0,.4)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return [new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }), []]; })();
  const m = new THREE.Mesh(spots[0], spots[1]); m.scale.set(w, 1, d); m.position.y = .03; m.renderOrder = 1; return m;
}
function blobs(s) {
  if (!spots?.[2].length) { blob(1, 1); for (let i = 0; i <= foes.length; i++) { const m = blob(1, 2.1); scene.add(m); spots[2].push(m); } }
  spots[2].forEach((m, i) => { const f = foes[i - 1], k = 1 - clamp((f ? f.y : s.y) * .35, 0, .6); m.visible = f ? f.root.visible : true; m.position.set(f ? f.x : s.x, .03, -(f ? f.d : s.dist) + .62); m.scale.set(k, 1, 2.1 * k); });
}
function draw() {
  scene.updateMatrixWorld(); // once per frame, not once per pass
  renderer.info.reset(); if (LITE) { renderer.setRenderTarget(null); renderer.render(scene, cam); return; }
  renderer.shadowMap.needsUpdate = true; renderer.setRenderTarget(shRT); renderer.render(scene, shCam); U.uReflOn.value = Q.refl ? 1 : 0; if (Q.refl) mirror.render(scene, cam);
  const sp = st === 'run' && !tut?.hold ? clamp((S.speed - 7) / 9) : 0; post.render(scene, cam, { blur: calm ? 0 : Q.blur * sp, speed: S.speed, rays: Q.rays, dusk: night, hit: S.hitFx });
}

let marks; function alerts() { marks ??= foes.map(() => { const t = tag('AWAS!', '#b3201b', '#ffffff'); t.scale.set(1.15, .43, 1); scene.add(t); return t; }); foes.forEach((f, i) => { marks[i].visible = f.root.visible && f.tele > 0; marks[i].position.set(f.x, f.y + 2.25, -f.d); }); }

/* ---------- adaptive resolution ---------- */
// Runs in every graphics mode. A step that does not make frames shorter is undone for a while, so a slow display or CPU never costs sharpness.
// Resizing costs one long frame, so it waits for a clear trend and is skipped when the CPU, not the GPU, is the limit.
let fr = [], tried = null, rest = 0, busy = 0, half = false, odd = false; const tuned = () => { half = false; fr = []; tried = null; rest = busy = 0; };
// Phones: drop pixels first. If 60 is still out of reach, hold a steady half rate, which looks smoother than a rate that jumps around.
function adaptPhone(ms) {
  if (document.hidden || ms > 900 || performance.now() < rest) return; fr.push(ms); if (fr.length < 45) return;
  const a = fr.sort((x, y) => x - y).slice(0, 41).reduce((x, y) => x + y) / 41; fr = [];
  if (half) { if (a > 40) { half = false; rest = performance.now() + 25000; } return; } if (a < 18.6) return;
  if (scale > .76) { scale = Math.max(.75, scale * .86); resize(); } else if (Q.ahead > 2) Q = { ...Q, ahead: 2 }; else if (a < 32) half = true;
}
function adapt(ms, cpu) {
  if (LITE) return adaptPhone(ms);
  if (document.hidden || ms > 900 || performance.now() < rest) return; busy += cpu; fr.push(ms); if (fr.length < 90) return;
  const a = fr.sort((x, y) => x - y).slice(0, 82).reduce((x, y) => x + y) / 82, c = busy / 90; fr = []; busy = 0;
  if (tried && a > tried.a * .97) { Q = tried.Q; scale = tried.scale; tried = null; rest = performance.now() + 25000; setShadow(); resize(); return; }
  tried = null; if (a < 18.6) return; const was = { a, Q, scale };
  if (Q.msaa && !touch) Q = { ...Q, msaa: 0, shadow: 1024 }; else if (c > 12 && Q.ahead > 4) Q = { ...Q, ahead: 4 }; else if (c > 12) return; else if (scale > .72) scale = Math.max(.7, scale * .88); else if (mode === 'auto' && Q.refl) Q = { ...Q, refl: 0, rays: false }; else if (mode === 'auto' && Q.ahead > 3) Q = { ...Q, ahead: 3 }; else return;
  tried = was; if (was.Q.shadow !== Q.shadow) setShadow(); resize();
}
const setShadow = () => { sun.shadow.mapSize.set(Q.shadow, Q.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null; };

let last = 0; function frame(now) {
  requestAnimationFrame(frame); if (half && (odd = !odd)) return; const raw = now - last, dt = Math.min(.05, raw / 1000 || .016); last = now; if (st === 'pause') return; const t = performance.now(); step(dt); draw(); adapt(raw, performance.now() - t);
}
function step(dt) {
  clock += dt; U.uTime.value = clock; if (st === 'run') { run(dt); drawHud(); }
  if (st === 'end') { S.endT += dt; const stop = S.arrived ? GOAL + 1.2 : 1e9; S.speed = S.arrived ? Math.min(S.speed, Math.max(0, (stop - S.dist) * 2.2)) : Math.max(0, S.speed - dt * 9); S.x = lerp(S.x, S.arrived ? 0 : S.x, dt * 4); S.dist += S.speed * dt; S.y = Math.max(0, S.y - dt * 6); S.roll *= .9; stream(Math.min(S.dist, GOAL)); if (!S.shown && S.endT > (S.arrived ? 2.6 : 2.2)) { S.shown = 1; result(); } }
  animate(tut?.hold ? 0 : dt); const on = st !== 'menu'; for (const f of foes) f.root.visible = on && !(st === 'end' && S.arrived) && f.d < S.dist + 34 && f.d > S.dist - (Math.abs(f.x - S.x) < 1.4 ? 1 : 2.4); if (on) animateRivals(foes, dt, clock, st === 'run'); alerts(); camera(dt); world(dt);
}

/* ---------- screens ---------- */
const show = id => { for (const s of document.querySelectorAll('.scr')) s.hidden = s.id !== id; $('hud').hidden = !(st === 'run' || st === 'pause' || (st === 'end' && !S.shown)); };
function pickHero(i, focus) {
  who = i; store.set('who', i); const swap = h => { if (who !== i || h === hero) return; if (hero) { scene.remove(hero.root); h.pose.set(hero.pose); } hero = h; scene.add(h.root); }; heroes[i] ? swap(heroes[i]) : getHero(i).then(swap);
  for (const b of document.querySelectorAll('input[name=who]')) b.checked = +b.value === i; }
const mapUi = () => {
  const open = !!store.get('menang', false); for (const b of document.querySelectorAll('input[name=map]')) { b.checked = b.value === M.id; if (b.value === 'sahur') b.disabled = !open; } $('locknote').hidden = open;
  $('lead').textContent = M.lead; $('clocklabel').textContent = M.clock; $('stops').replaceChildren(...M.stops.map(t => { const e = document.createElement('span'); e.textContent = t; return e; })); $('boardtitle').textContent = `Jumlah ${M.word}`;
  const b = store.get(M.best, null); $('best').textContent = b === null ? '' : `Skor terbaik map ${M.night ? 'Sahur' : 'Sore'}: ${b.toLocaleString('id-ID')}`;
};
async function pickMap(id) {
  const m = MAPS[id]; if (m === M || swapping) return; swapping = true;
  if (!ready[id]) { done = 0; total = work(m); $('bar').style.width = 0; $('loadmsg').textContent = m.night ? 'Warung sahur lagi pasang tenda...' : 'Pedagang lagi buka lapak...'; $('load').hidden = false; await new Promise(r => setTimeout(r, 40)); }
  try { setTimeOfDay(.2, null, id); clouds.bake(clock); await pieces(m); M = m; store.set('map', id); envs = lib.env?.[id] ?? []; glowP.visible = !m.night; heroes.forEach(h => { if (h) h.torch.visible = !!M.night; }); swapping = false; $('load').hidden = true; menu(); document.querySelector(`input[name=map][value=${id}]`).focus({ preventScroll: true }); }
  catch (e) { console.error(e); swapping = false; $('load').classList.add('err'); $('loadmsg').textContent = 'Map gagal dimuat. Muat ulang halaman, lalu coba lagi.'; }
}
function menu() { st = 'menu'; tut = null; $('tip').hidden = true; $('nota').classList.remove('look'); music(false); reset(); tCam = 0; camP.set(0, 0, 0); S.look = null; mapUi(); show('menu'); camera(1); camP.copy(tmpV); $('play').focus({ preventScroll: true }); }
function start(again) { if (swapping) return; initAudio(); hold(false); const from = st === 'menu'; if (!from) reset(); else { S.next = 46; } st = 'run'; tCam = 1.4; S.speed = 2; show(''); hudT = ''; drawHud(); music(true, M.night); say('Ambil yang ada di nota!', 'good'); document.activeElement?.blur?.(); if (!from) { camP.set(0, 5, 9); S.look = null; } tut = null; $('tip').hidden = true; if (needLesson(again)) { teachStart(); say('Latihan dulu sebentar', 'good'); } }
function pause() { if (st !== 'run') return; st = 'pause'; hold(true); show('paused'); $('resume').focus(); }
function resume() { if (st !== 'pause') return; hold(false); st = 'run'; last = performance.now(); show(''); document.activeElement?.blur?.(); }
function finish(arrived) { st = 'end'; send(); S.arrived = arrived; S.endT = 0; S.slide = S.stun = S.spin = S.safe = 0; hero.root.visible = true; music(false); play(arrived && M.night ? 'full' : M.call); say(arrived ? M.home : M.late, arrived ? 'good' : ''); S.opened = arrived && !M.night && !store.get('menang', false); if (S.opened) store.set('menang', true); }
const SHARE = 'Bagikan skor'; let shared = '', shareT = 0;
// HP membuka menu berbagi bawaan. Laptop menyalin teksnya, karena menu berbagi di sana jarang berisi WhatsApp.
async function share() {
  const url = location.origin + location.pathname.replace(/index\.html$/, ''), b = $('share'), note = t => { b.textContent = t; clearTimeout(shareT); shareT = setTimeout(() => { b.textContent = SHARE; }, 3000); };
  if (navigator.share && matchMedia('(pointer:coarse)').matches) try { return await navigator.share({ text: shared, url }); } catch (e) { if (e.name === 'AbortError') return; }
  try { await navigator.clipboard.writeText(`${shared} ${url}`); note('Sudah disalin'); } catch { note('Gagal menyalin'); }
}
function shopCard() {
  const a = runAd(M.id); $('kios').hidden = !a; if (!a) return; const i = $('kiosimg'); i.hidden = true; i.onload = () => { i.hidden = false; }; if (a.gambar) i.src = a.gambar; else i.removeAttribute('src');
  for (const k of ['nama', 'teks', 'kontak', 'alamat']) { const e = $('kios' + k); e.textContent = a[k] || ''; e.hidden = !a[k]; }
}
function result() {
  shopCard();
  const n = S.n, rk = rank(), sec = S.arrived ? Math.floor(S.time) : 0, rows = [['Sesuai pesanan', n.list, PTS.list], ['Di luar pesanan', n.off, PTS.off], ['Rebutan sisa 1', n.hot, PTS.hot], [M.night ? 'Ga bisa dimakan' : 'Bukan takjil', n.trap, PTS.trap], ['Nota lengkap', n.order, PTS.order], ['Kembalian (ribu)', n.change, PTS.change]]; if (RANK[rk - 1]) rows.push([`Juara ${rk} rebutan`, 1, RANK[rk - 1]]); if (S.arrived) rows.push(['Sampai rumah', 1, PTS.home], ['Sisa waktu (detik)', sec, PTS.sec]);
  const tot = rows.reduce((a, r) => a + r[1] * r[2], 0), old = store.get(M.best, null), f = x => x.toLocaleString('id-ID'); if (old === null || tot > old) store.set(M.best, tot);
  $('endtitle').textContent = S.arrived ? M.endHome : M.endLate; $('endsub').textContent = S.arrived ? M.subHome(mmss(sec)) : M.subLate(Math.max(1, Math.ceil((GOAL - S.dist) / 10) * 10)); $('gosahur').hidden = !S.opened; $('change').hidden = !!S.opened;
  $('rows').replaceChildren(...rows.map(r => { const tr = document.createElement('tr'); [r[0], `${r[1]} x ${f(r[2])}`, f(r[1] * r[2] || 0)].forEach((t, i) => { const c = document.createElement(i ? 'td' : 'th'); if (!i) c.scope = 'row'; c.textContent = t; tr.append(c); }); return tr; })); $('total').textContent = f(tot);
  $('board').replaceChildren(...[{ name: 'Lu', n: S.bag, me: 1 }, ...foes].sort((a, b) => b.n - a.n || (b.me ? 1 : -1)).map(q => { const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('b'); a.textContent = q.name; b.textContent = q.n; if (q.me) li.className = 'me'; li.append(a, b); return li; })); $('record').textContent = old !== null && tot > old ? `Rekor baru. Sebelumnya ${f(old)}.` : old !== null ? `Skor terbaik: ${f(Math.max(old, tot))}` : 'Skor pertama tercatat di perangkat ini.'; if (S.opened) $('record').textContent += ' Map Sahur sekarang kebuka.'; shared = `Gua dapat ${f(tot)} poin di War takjil map ${M.night ? 'Sahur' : 'Sore'}, ${S.arrived ? `juara ${rk} dari 5 rebutan takjil. Berani lawan skor gua?` : 'tapi belum sampai rumah. Lu bisa lebih jauh?'}`; $('share').textContent = SHARE; show('end'); $(S.opened ? 'gosahur' : 'again').focus({ preventScroll: true });
}
const soundUi = () => { for (const b of document.querySelectorAll('.snd')) { b.setAttribute('aria-pressed', sound); b.textContent = sound ? 'Suara: nyala' : 'Suara: mati'; } setSound(sound); };
for (const b of document.querySelectorAll('.snd')) b.onclick = () => { sound = !sound; store.set('sound', sound); soundUi(); };
for (const b of document.querySelectorAll('input[name=map]')) b.onchange = () => pickMap(b.value);
for (const b of document.querySelectorAll('input[name=who]')) b.onchange = () => pickHero(+b.value);
$('skip').onclick = () => { if (tut && st === 'run') teachEnd(false); $('skip').blur(); }; $('retrain').onclick = async () => { if (M !== MAPS.sore) await pickMap('sore'); store.set('latih', false); start(true); };
$('play').onclick = start; $('again').onclick = start; $('change').onclick = menu; $('share').onclick = share; $('gosahur').onclick = () => { menu(); pickMap('sahur'); }; $('pausebtn').onclick = pause; $('resume').onclick = resume; $('restart').onclick = start; $('quit').onclick = () => { hold(false); menu(); };
$('gfx').value = mode; $('gfx').onchange = e => { mode = e.target.value; store.set('gfx', mode); Q = quality(); scale = 1; tuned(); setShadow(); resize(); };
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); }); addEventListener('blur', () => pause()); addEventListener('resize', resize);
cv.addEventListener('webglcontextlost', e => { e.preventDefault(); $('load').hidden = false; $('load').classList.add('err'); $('loadmsg').textContent = 'Memori grafik habis. Muat ulang halaman, lalu pilih grafik Ringan.'; });

if (location.hostname === 'localhost') window.G = { pickMap, waiting, get tut() { return tut; }, get M() { return M; }, get S() { return S; }, get st() { return st; }, get Q() { return Q; }, get scale() { return scale; }, get foes() { return foes; }, rank, renderer, post, mirror, scene, shCam, shRT, items, obst, OBST, act, step, draw, start, menu, finish, wanted, ITEMS, LANE, GOAL, cam, U };
try { setShadow(); if (M.night) { total = 0; total = work(M) + 14; } await build(); envs = lib.env?.[M.id] ?? []; heroes.forEach(h => { if (h) h.torch.visible = !!M.night; }); pickHero(who ? 1 : 0); soundUi(); menu(); scene.matrixWorldAutoUpdate = false; $("load").hidden = true; requestAnimationFrame(frame); }
catch (e) { console.error(e); $('load').classList.add('err'); $('loadmsg').textContent = 'Game gagal dimuat. Periksa koneksi, lalu muat ulang halaman.'; }
