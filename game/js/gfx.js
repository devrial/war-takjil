import * as THREE from 'three';
import { air, airTex } from './langit.js';

export const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };

// Lite path for slow phones: diffuse materials, no shadow map, no post chain. Tone mapping moves into the material shaders.
export let LITE = false;
export const setLite = () => {
  LITE = true; U.uFogDen.value = .0082;
  THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\([^}]*\}/, `vec3 CustomToneMapping(vec3 c){c*=.72;c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,1.14);return mix(c,c*c*(3.-2.*c),.32);}`);
};

// Uniforms shared by every material, the sky and the final pass.
export const U = {
  uSunDir: { value: new THREE.Vector3(.16, .22, -1).normalize() },
  uSunCol: { value: new THREE.Color(5, 3.4, 2) },
  uFogCol: { value: new THREE.Color(.8, .6, .45) },
  uFogDen: { value: .0062 },
  uZenith: { value: new THREE.Color(.16, .32, .62) },
  uHorizon: { value: new THREE.Color(1, .72, .45) },
  uTime: { value: 0 },
  uRefl: { value: null },
  uReflM: { value: new THREE.Matrix4() },
  uReflOn: { value: 0 },
  uNoise: { value: null },
  uLamp: { value: 0 }, // night map: strength of street lamps, stars and torch
  uTorch: { value: new THREE.Vector3() },
  uAir: { value: airTex }, // scattering table: row 0 Rayleigh, row 1 Mie
  uAirK: { value: 1 },
  uCloudA: { value: null }, uCloudB: { value: null }, uCloudK: { value: 1 },
};

/* ---------- tileable noise and texture sets ---------- */
const H = new Float32Array(65536); { const r = rng(7); for (let i = 0; i < 65536; i++) H[i] = r(); }
const h2 = (x, y, s) => H[(x * 374 + y * 6683 + s * 1187) & 65535];
export function vnoise(x, y, per, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), m = a => ((a % per) + per) % per;
  const a = m(xi), b = m(xi + 1), c = m(yi), d = m(yi + 1);
  return lerp(lerp(h2(a, c, s), h2(b, c, s), u), lerp(h2(a, d, s), h2(b, d, s), u), v);
}
export function fbm(x, y, per, oct = 5, s = 0) {
  let f = 0, a = .5; for (let i = 0; i < oct; i++) { f += a * vnoise(x, y, per, s + i); x *= 2; y *= 2; per *= 2; a *= .5; } return f;
}
function canvasTex(cv, srgb, aniso = 8) {
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = LITE ? 2 : aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
// fn(u,v) returns [r,g,b (0..1 sRGB), height, roughness]; yields map + normalMap + roughnessMap
function texSet(n, strength, fn) {
  if (LITE) n = Math.min(n, 512);
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'); return [c, x, x.createImageData(n, n)]; };
  const [c1, x1, d1] = mk(), [c2, x2, d2] = mk(), [c3, x3, d3] = mk(), hh = new Float32Array(n * n);
  for (let y = 0, i = 0; y < n; y++) for (let x = 0; x < n; x++, i++) {
    const o = fn(x / n, y / n), k = i * 4;
    d1.data[k] = o[0] * 255; d1.data[k + 1] = o[1] * 255; d1.data[k + 2] = o[2] * 255; d1.data[k + 3] = 255;
    d3.data[k] = 255; d3.data[k + 1] = o[4] * 255; d3.data[k + 2] = 0; d3.data[k + 3] = 255; hh[i] = o[3];
  }
  if (LITE) { x1.putImageData(d1, 0, 0); return { map: canvasTex(c1, true) }; }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = (y * n + x) * 4, dx = (hh[y * n + (x + 1) % n] - hh[y * n + (x + n - 1) % n]) * strength, dy = (hh[((y + 1) % n) * n + x] - hh[((y + n - 1) % n) * n + x]) * strength;
    const l = 1 / Math.hypot(dx, dy, 1); d2.data[k] = (-dx * l * .5 + .5) * 255; d2.data[k + 1] = (dy * l * .5 + .5) * 255; d2.data[k + 2] = (l * .5 + .5) * 255; d2.data[k + 3] = 255;
  }
  x1.putImageData(d1, 0, 0); x2.putImageData(d2, 0, 0); x3.putImageData(d3, 0, 0);
  return { map: canvasTex(c1, true), normalMap: canvasTex(c2), roughnessMap: canvasTex(c3) };
}

// Photographed surfaces from Poly Haven (CC0). Slow phones get a small colour map only; a failed download falls back to texSet.
const photo = name => {
  const get = (f, srgb) => new THREE.TextureLoader().loadAsync(new URL(`../aset/permukaan/${f}.webp`, import.meta.url).href).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = LITE ? 2 : 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; });
  const all = LITE ? get(name + '-k', true).then(map => ({ map })) : Promise.all([get(name, true), get(name + '-n')]).then(([map, normalMap]) => ({ map, normalMap, roughness: .86 }));
  return Promise.race([all, new Promise((_, no) => setTimeout(no, 12000, Error('terlalu lama')))]).catch(e => { console.warn('Tekstur gagal dimuat', name, e); });
};

/* ---------- material factory: adds sun-scattered fog, rim light and backlit cloth ---------- */
const FOG_GLSL = `
uniform vec3 uSunDir,uSunCol,uFogCol;uniform float uFogDen;
vec3 fogColor2(vec3 d){float s=max(dot(d,uSunDir),0.);return uFogCol*(.86+.2*s*s)+uSunCol*(.045*pow(s,5.)+.10*pow(s,40.));}
vec3 fogAmt(float l,float y){float h=y*.022,g=abs(h)<.001?1.:(1.-exp(-h))/h;return 1.-exp(-pow(l*uFogDen*mix(1.,g,.75),1.35)*vec3(.93,1.,1.12));}`;
export function patch(m, o = {}) {
  m.onBeforeCompile = sh => {
    for (const k in U) sh.uniforms[k] = U[k];
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFW;varying vec3 vWP;varying vec4 vRf;uniform mat4 uReflM;')
      .replace('#include <fog_vertex>', `vFW=(vec4(mvPosition.xyz,0.)*viewMatrix).xyz;vec4 wpp=modelMatrix*vec4(transformed,1.);vWP=wpp.xyz;vRf=uReflM*wpp;`);
    let f = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vFW;varying vec3 vWP;varying vec4 vRf;uniform sampler2D uNoise,uRefl;uniform float uReflOn;${FOG_GLSL}`);
    let pre = '';
    if (o.back) pre += `outgoingLight+=diffuseColor.rgb*uSunCol*${o.back.toFixed(3)};`;
    if (o.lit) {
      f = f.replace('uniform float uReflOn;', 'uniform float uReflOn,uLamp;uniform vec3 uTorch;');
      pre += `if(uLamp>0.&&uTorch.z-vWP.z<95.){float lz=(-vWP.z-14.5)/20.,n=floor(lz+.5);vec3 d=vec3((mod(n,2.)<.5?3.3:-3.3)-vWP.x,5.2-vWP.y,(lz-n)*20.);float r2=dot(d,d);
        float a=(.3+.7*max(dot(normal,normalize((viewMatrix*vec4(d,0.)).xyz)),0.))*46./(r2+4.);vec3 t=vWP-uTorch;float fw=-t.z,b=0.;if(fw<50.){float q=length(t.xy+vec2(0.,fw*.05))/(max(fw,0.)*.34+.7);
        b=smoothstep(1.,.1,q)*smoothstep(-.4,2.5,fw)*2.1/(1.+fw*fw*.006)+.5/(1.+dot(t,t)*.22);}outgoingLight+=diffuseColor.rgb*(vec3(1.,.66,.34)*a+vec3(1.,.93,.78)*b)*uLamp;}`;
    }
    if (o.rim) pre += `{float r=pow(1.-saturate(dot(normal,normalize(vViewPosition))),3.);outgoingLight+=uSunCol*r*${o.rim.toFixed(3)}*(diffuseColor.rgb+.12);}`;
    if (o.road && LITE) {
      f = f.replace('#include <map_fragment>', `#include <map_fragment>\nfloat pn=texture2D(uNoise,vWP.xz/19.).r*.62+.19,damp=smoothstep(.34,.56,pn),pud=smoothstep(.48,.58,pn)*${o.road.toFixed(2)};diffuseColor.rgb*=mix(1.,.5,max(damp*.7,pud));`)
        .replace('uniform sampler2D uNoise', 'uniform vec3 uZenith,uHorizon;uniform sampler2D uNoise');
      pre += `{vec3 d=normalize(vFW);d.y=abs(d.y);float fr=.03+.97*pow(1.-d.y,4.);outgoingLight=mix(outgoingLight,mix(uHorizon,uZenith,d.y)*.55+uSunCol*(.05*pow(max(dot(d,uSunDir),0.),24.)),fr*mix(.12+.2*damp,.8,pud));}`;
    } else if (o.road) {
      f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float pn=texture2D(uNoise,vWP.xz/19.).r*.62+texture2D(uNoise,vWP.zx/6.3).g*.38;
        float pud=smoothstep(.48,.64,pn)*${o.road.toFixed(2)};float damp=smoothstep(.34,.56,pn);
        roughnessFactor=mix(mix(roughnessFactor,.42,damp),.045,pud);diffuseColor.rgb*=mix(1.,.5,max(damp*.7,pud));`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nnormal=normalize(mix(normal,nonPerturbedNormal,pud*.97));{vec3 dn=fwidth(normal);roughnessFactor=min(1.,sqrt(roughnessFactor*roughnessFactor+min(dot(dn,dn)*.6,.35)));}`);
      pre += `if(uReflOn>.5){vec3 V=normalize(vViewPosition);float fr=.03+.97*pow(1.-saturate(dot(nonPerturbedNormal,V)),4.);
        vec2 ru=vRf.xy/vRf.w+(normal.xy-nonPerturbedNormal.xy)*.022;float lod=mix(3.3,.6,pud);vec3 rc=vec3(0.);
        for(int i=0;i<8;i++){float a=float(i)*2.4,q=sqrt((float(i)+.5)/8.);vec3 s=textureLod(uRefl,ru+vec2(cos(a),sin(a))*q*mix(vec2(.034,.05),vec2(.002,.006),pud),lod).rgb;rc+=s*min(1.,7./max(max(s.r,s.g),max(s.b,.01)));}
        outgoingLight=mix(outgoingLight,rc*.125,saturate(fr*mix(.30+.35*damp,.95,pud)));}`;
    }
    f = f.replace('#include <opaque_fragment>', pre + `{float fl=length(vFW);outgoingLight=mix(outgoingLight,fogColor2(vFW/fl),fogAmt(fl,vFW.y));}\n#include <opaque_fragment>${o.still && !LITE ? '\ngl_FragColor.a=0.;' : ''}`); // alpha 0 marks runners, who move with the camera and stay sharp
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => JSON.stringify(o);
  return m;
}

const surface = ({ roughness, metalness, envMapIntensity, normalScale, roughnessMap, metalnessMap, ...o }, p) => patch(LITE ? new THREE.MeshLambertMaterial({ vertexColors: true, ...o })
  : new THREE.MeshStandardMaterial(Object.fromEntries(Object.entries({ vertexColors: true, roughness, metalness, envMapIntensity, normalScale, roughnessMap, metalnessMap, ...o }).filter(e => e[1] !== undefined))), { ...p, lit: 1 });
export const MAT = {};
export const skinMat = (map, normalMap) => surface({ map, normalMap: normalMap ?? undefined, vertexColors: false, roughness: .95, envMapIntensity: .8 }, { rim: .07, still: 1 });
export const folkMat = map => surface({ map, roughness: .92, envMapIntensity: .8 }, { rim: .07 });
export const TILE = { plaster: 3, roof: 3.2, metal: 1.4, wood: 1.1, fabric: .8, paving: 2, aspal: 4, concrete: 3 };

export async function makeMaterials(step) {
  const shots = ['aspal', 'paving', 'dinding', 'genteng'].map(photo);
  const n = new Uint8Array(512 * 512 * 4);
  for (let y = 0, i = 0; y < 512; y++) for (let x = 0; x < 512; x++, i += 4) {
    n[i] = fbm(x / 64, y / 64, 8, 6, 3) * 255; n[i + 1] = fbm(x / 32, y / 32, 16, 5, 11) * 255; n[i + 2] = fbm(x / 128, y / 128, 4, 7, 23) * 255; n[i + 3] = 255;
  }
  const nt = new THREE.DataTexture(n, 512, 512); nt.wrapS = nt.wrapT = THREE.RepeatWrapping; nt.magFilter = THREE.LinearFilter; nt.minFilter = THREE.LinearMipmapLinearFilter; nt.generateMipmaps = true; nt.needsUpdate = true; U.uNoise.value = nt;
  await step();
  const std = surface;

  const asphalt = await shots[0] ?? texSet(1024, 5, (u, v) => {
    const g = h2(u * 1024 | 0, v * 1024 | 0, 9), a = fbm(u * 128, v * 128, 128, 2, 4), b = fbm(u * 6, v * 6, 6, 3, 8);
    const crack = Math.abs(fbm(u * 5, v * 5, 5, 4, 31) - .49), c = crack < .006 ? 1 : 0, st = g > .9 ? .13 : 0;
    const l = .235 + (a - .48) * .2 + (b - .48) * .16 + st - c * .12; return [l * 1.02, l, l * .98, a * .7 + g * .35 - c * .7, .78 + b * .2];
  }); await step();
  const paving = await shots[1] ?? texSet(512, 7, (u, v) => {
    const row = v * 8 | 0, x = u * 4 + (row & 1) * .5, bx = x - Math.floor(x), by = v * 8 % 1, e = Math.min(bx * 2, 2 - bx * 2, by, 1 - by), j = smooth(.03, .12, e);
    const t = h2(Math.floor(x) & 3, row, 5), nn = fbm(u * 32, v * 32, 32, 4, 2), l = (.44 + t * .13 + (nn - .5) * .24) * lerp(.42, 1, j);
    return [l * 1.06, l * .97, l * .88, j * .9 + nn * .3, .72 + nn * .25];
  }); await step();
  const plaster = await shots[2] ?? texSet(512, 3, (u, v) => {
    const a = fbm(u * 8, v * 8, 8, 6, 14), b = fbm(u * 24, v * 3, 24, 4, 19), g = smooth(.5, .85, b) * .12, l = .92 - g + (a - .5) * .2;
    return [l, l * .985, l * .955, a * .8, .82 + a * .15];
  }); await step();
  const roof = await shots[3] ?? texSet(512, 9, (u, v) => {
    const row = v * 6, r = row | 0, f = row % 1, x = u * 6 + (r & 1) * .5, c = x % 1, curve = Math.sin(c * Math.PI), t = h2(Math.floor(x) % 6, r, 3), nn = fbm(u * 24, v * 24, 24, 4, 6);
    const l = (.62 + t * .25 + (nn - .5) * .35) * lerp(.5, 1, smooth(0, .18, f)) * (.75 + .25 * curve); return [l, l, l, curve * .7 + f * .8, .75 + nn * .2];
  }); await step();
  const metal = texSet(256, 10, (u, v) => {
    const c = Math.sin(u * Math.PI * 2 * 8) * .5 + .5, nn = fbm(u * 8, v * 8, 8, 5, 12), rust = smooth(.56, .7, nn), l = .78 + (nn - .5) * .2;
    return [l, l * lerp(1, .72, rust), l * lerp(1, .5, rust), c * .7, .4 + rust * .4 + nn * .1];
  });
  const wood = texSet(256, 5, (u, v) => {
    const pl = u * 4 | 0, e = u * 4 % 1, j = smooth(0, .06, Math.min(e, 1 - e)), g = fbm(u * 32, v * 4 + pl, 32, 4, pl), l = (.66 + g * .45 + h2(pl, 0, 2) * .12) * lerp(.4, 1, j);
    return [l, l * .93, l * .84, g * .5 + j, .7 + g * .2];
  });
  const fabric = texSet(256, 3, (u, v) => {
    const w = Math.sin(u * 402) * Math.sin(v * 402), f = fbm(u * 6, v * 6, 6, 4, 21), l = .9 + w * .05 + (f - .5) * .25; return [l, l, l, w * .3 + f * 1.8, .88];
  }); await step();

  Object.assign(MAT, {
    road: std({ ...asphalt, vertexColors: false, normalScale: new THREE.Vector2(1, 1).multiplyScalar(asphalt.roughness ? 1.5 : .8) }, { road: 1 }), aspal: std({ ...asphalt }),
    roadK: std({ ...paving, vertexColors: false }, { road: .8 }),
    paving: std({ ...paving }), plaster: std({ ...plaster }), roof: std({ ...roof }),
    metal: std({ ...metal, metalness: .55 }), wood: std({ ...wood }),
    fabric: std({ ...fabric, side: THREE.DoubleSide }, { back: .055 }),
    plain: std({ roughness: .72 }, { rim: .05 }),
    gloss: std({ roughness: .22, metalness: .08, envMapIntensity: 1.3 }, { rim: .03 }),
    chrome: std({ roughness: .18, metalness: .95 }),
    glass: std({ roughness: .06, metalness: .85, envMapIntensity: 1.5 }),
    clear: std({ roughness: .05, metalness: 0, transparent: true, opacity: .36, depthWrite: false }, { rim: .12 }),
    glow: patch(new THREE.MeshBasicMaterial({ vertexColors: true })),
    mark: std({ roughness: .6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    body: std({ roughness: .78 }, { rim: .11, still: 1 }),
  });

  // tower facades: window grid with baked lit rooms
  const R = rng(91);
  [['#8a98a8', '#22323f', 0], ['#cbb9a2', '#2b3238', 1], ['#4a5866', '#16242e', 2]].forEach(([wall, gl, kind], q) => {
    const N = 1024, mk = () => { const c = document.createElement('canvas'); c.width = c.height = N; return [c, c.getContext('2d')]; };
    const [a, A] = mk(), [e, E] = mk(), [r, Rr] = mk();
    A.fillStyle = wall; A.fillRect(0, 0, N, N); A.globalCompositeOperation = 'multiply'; for (let i = 0; i < 9; i++) A.drawImage(plaster.map.image, i % 3 * N / 3, (i / 3 | 0) * N / 3, N / 3 + 1, N / 3 + 1); A.globalCompositeOperation = 'source-over'; E.fillStyle = '#000'; E.fillRect(0, 0, N, N); Rr.fillStyle = 'rgb(255,190,20)'; Rr.fillRect(0, 0, N, N);
    const cols = kind === 1 ? 10 : 12, rows = 12, cw = N / cols, rh = N / rows;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const mx = kind === 1 ? cw * .2 : 5, my = kind === 0 ? rh * .24 : kind === 1 ? rh * .22 : 4, X = x * cw + mx, Y = y * rh + my, W = cw - mx * 2, HH = rh - my * 2;
      const g = A.createLinearGradient(0, Y, 0, Y + HH); g.addColorStop(0, gl); g.addColorStop(1, '#4b6273'); A.fillStyle = g; A.fillRect(X, Y, W, HH);
      if (R() < .35) { A.fillStyle = 'rgba(225,215,195,.35)'; A.fillRect(X, Y, W, HH * (.2 + R() * .5)); }
      Rr.fillStyle = 'rgb(255,22,205)'; Rr.fillRect(X, Y, W, HH);
      if (R() < .42) { const b = .35 + R() * .65, w = R() < .75; E.fillStyle = w ? `rgb(${255 * b},${190 * b},${105 * b})` : `rgb(${190 * b},${215 * b},${235 * b})`; E.fillRect(X, Y, W, HH); E.fillStyle = 'rgba(0,0,0,.45)'; E.fillRect(X, Y + HH * .62, W, HH * .38); }
    }
    A.fillStyle = 'rgba(0,0,0,.14)'; for (let y = 0; y < rows; y++) A.fillRect(0, y * rh, N, 3);
    const rt = canvasTex(r);
    MAT['fac' + q] = std({ map: canvasTex(a, true), emissiveMap: canvasTex(e, true), emissive: 0xffffff, emissiveIntensity: .5, roughnessMap: rt, metalnessMap: rt, metalness: 1, roughness: 1, envMapIntensity: 1.2 });
  }); await step();

  // foliage atlas: two leafy twigs on the left (stem at the bottom edge), a palm frond top right, bark bottom right
  const c = document.createElement('canvas'); c.width = c.height = 1024; const x = c.getContext('2d'); x.lineCap = 'round';
  const leafAt = (X, Y, a, s, l) => {
    const h = 66 + R() * 32, q = 27 + R() * 17; x.save(); x.translate(X, Y); x.rotate(a); for (const f of [1, -1]) { x.fillStyle = `hsl(${h},${q}%,${l * (f > 0 ? 1.16 : .86)}%)`; x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(s * .25, f * s * .36, s * .7, f * s * .3, s, 0); x.lineTo(0, 0); x.fill(); }
    x.strokeStyle = `hsla(${h - 12},40%,${l + 16}%,.7)`; x.lineWidth = 1.4; x.beginPath(); x.moveTo(0, 0); x.lineTo(s * .94, 0); x.stroke(); x.restore();
  };
  for (const oy of [0, 512]) {
    x.save(); x.beginPath(); x.rect(2, oy + 2, 508, 508); x.clip(); const tw = [];
    for (let b = 0; b < 11; b++) { const side = b & 1 ? 1 : -1, y0 = 500 - b * 36, a = -Math.PI / 2 + side * (1.12 - b * .085) + (R() - .5) * .25, l = 205 - Math.abs(b - 4) * 13 + R() * 26; tw.push([256 + Math.sin(b) * 6, oy + y0, a, l]); } tw.push([256, oy + 508, -Math.PI / 2, 420]);
    x.strokeStyle = '#4d3f28'; for (const [X, Y, a, l] of tw) { x.lineWidth = l > 300 ? 8 : 4; x.beginPath(); x.moveTo(X, Y); x.lineTo(X + Math.cos(a) * l, Y + Math.sin(a) * l); x.stroke(); }
    for (const pass of [0, 1]) for (const [X, Y, a, l] of tw) for (let t = l > 300 ? .3 : .14; t < 1.02; t += l > 300 ? .036 : .062) for (const f of [1, -1]) leafAt(X + Math.cos(a) * l * t, Y + Math.sin(a) * l * t, a + f * (.95 - t * .5) + (R() - .5) * .7, 44 + R() * 24, (pass ? 27 : 17) + R() * 13);
    x.restore();
  }
  for (let i = 0; i < 74; i++) for (const s of [-1, 1]) { // leaflets lean towards the tip
    const X = 530 + i * 6.3, len = 215 * Math.sin(Math.PI * Math.min(1, .16 + i / 80)) * (.86 + R() * .22), l = 24 + R() * 20, sag = 22 + R() * 26; x.fillStyle = `hsl(${74 + R() * 24},${32 + R() * 14}%,${l}%)`; x.beginPath(); x.moveTo(X - 4, 256); x.quadraticCurveTo(X + sag * .6, 256 + s * len * .5, X + sag + 26, 256 + s * len); x.quadraticCurveTo(X + sag * .6 + 11, 256 + s * len * .45, X + 5, 256); x.fill();
  }
  x.strokeStyle = '#8d8a4c'; x.lineWidth = 9; x.beginPath(); x.moveTo(516, 256); x.lineTo(1006, 256); x.stroke();
  { const im = x.createImageData(512, 512); for (let y = 0, i = 0; y < 512; y++) for (let X = 0; X < 512; X++, i += 4) { const u = X / 512, v = y / 512, w = fbm(u * 8, v * 8, 8, 3, 4), r = fbm(u * 22 + w * 2.4, v * 5, 1e4, 4, 9), g = Math.min(1, Math.abs(r - .47) * 5.2), k = .42 + .5 * g + .22 * (fbm(u * 60, v * 60, 60, 2, 2) - .4), m = smooth(.5, .68, w) * .3; im.data[i] = lerp(168, 128, m) * k; im.data[i + 1] = lerp(148, 140, m) * k; im.data[i + 2] = lerp(124, 92, m) * k; im.data[i + 3] = 255; } x.putImageData(im, 512, 512); }
  const lt = canvasTex(c, true); lt.wrapS = lt.wrapT = THREE.ClampToEdgeWrapping;
  MAT.leaf = std({ map: lt, alphaTest: .42, side: THREE.DoubleSide, roughness: .7 }, { back: .07 });
  await step();
}

/* ---------- painted sign atlas ---------- */
const S = [
  ['ES BUAH', 'segar, dingin', '#0f6b4f', '#fff6d8'], ['KOLAK PISANG', 'santan asli', '#8a3b12', '#ffe9b0'], ['GORENGAN', 'masih panas', '#f2b01e', '#8c1c13'], ['ES CENDOL', 'gula aren', '#f6efd9', '#1c6b3a'],
  ['KURMA', 'curah & kotak', '#5b2412', '#ffd98a'], ['KLEPON', 'isi gula merah', '#2f7d32', '#ffffff'], ['ES KELAPA', 'muda, utuh', '#e8f0dc', '#1f6d3c'], ['KUE BASAH', 'lapis, dadar, lemper', '#c2255c', '#fff1f4'],
  ['BAKSO', 'urat & halus', '#c81e1e', '#ffe14d'], ['MIE AYAM', 'pangsit rebus', '#ffd21f', '#b01313'], ['PECEL LELE', 'ayam, bebek, tempe', '#f7f3e8', '#c0151b'], ['SATE MADURA', 'bumbu kacang', '#b3201b', '#fff'],
  ['WARUNG KOPI', 'maghrib sampai imsak', '#2d1d14', '#f4d9a8'], ['WARTEG', 'lauk komplit', '#1d4fa0', '#fff'], ['NASI UDUK', 'sahur siap', '#16789c', '#fff'], ['PANGKAS RAMBUT', 'pria', '#f4f4f0', '#163a7a'],
  ['TOKO SEMBAKO', 'beras, minyak, gula', '#136a43', '#ffe45c'], ['APOTEK', '', '#fff', '#0d7a46'], ['PULSA & DATA', 'token listrik', '#d9480f', '#fff'], ['TOKO KAIN', 'sarung, mukena', '#5a2a6b', '#ffe6b8'],
  ['HALTE', 'arah kampung', '#0d3b66', '#fff'], ['PARKIR', 'motor', '#1557b0', '#fff'], ['BUBUR AYAM', 'sahur & pagi', '#ffcf33', '#7a1f12'], ['TAMBAL BAN', '', '#22252a', '#ffd21f'],
];
const WIDE = [['PASAR TAKJIL RAMADHAN', 'Setiap sore sampai maghrib', '#0f5b49', '#ffe7a3'], ['MARHABAN YA RAMADHAN', 'Warga RT 05', '#f7f0dc', '#0f5b49'], ['MARI MAKMURKAN MASJID', 'Tarawih, tadarus, kajian subuh', '#b3281e', '#ffeec2'], ['BAGI TAKJIL GRATIS', 'silakan ambil secukupnya', '#f2b01e', '#5b1a10']];
export function makeSigns() {
  const c = document.createElement('canvas'); c.width = c.height = 2048; const x = c.getContext('2d'), R = rng(5);
  const put = (a, X, Y, W, Hh) => {
    const [t, s, bg, fg] = a; x.save(); x.beginPath(); x.rect(X, Y, W, Hh); x.clip(); x.fillStyle = bg; x.fillRect(X, Y, W, Hh);
    x.strokeStyle = fg; x.lineWidth = 6; x.strokeRect(X + 13, Y + 13, W - 26, Hh - 26); x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle';
    let fs = s ? 104 : 120; do { x.font = `400 ${fs}px "Lilita One",Impact,sans-serif`; fs -= 3; } while (x.measureText(t).width > W - 64);
    const cy = Y + Hh * (s ? .43 : .52); x.save(); x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowOffsetX = 5; x.shadowOffsetY = 5; x.fillText(t, X + W / 2, cy); x.restore();
    if (s) { x.font = '700 38px "Baloo 2",Arial,sans-serif'; x.fillText(s, X + W / 2, Y + Hh * .77); }
    for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(${R() < .5 ? '30,20,10' : '255,255,255'},${R() * .07})`; x.fillRect(X + R() * W, Y, 2 + R() * 26, Hh); } x.restore();
  };
  S.forEach((s, i) => put(s, i % 4 * 512, (i >> 2) * 256, 512, 256)); WIDE.forEach((s, i) => put(s, i % 2 * 1024, 1536 + (i >> 1) * 256, 1024, 256));
  const t = canvasTex(c, true); MAT.sign = surface({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: .12, roughness: .55, side: THREE.DoubleSide }, { back: .02 });
}
// Banner faces: brighter than the painted signs, because the low sun is always behind them.
const adMats = [];
export const adMat = cv => { const t = canvasTex(cv, true), m = surface({ map: t, emissiveMap: t, emissive: 0xffffff, emissiveIntensity: .3, roughness: .7, vertexColors: false }, { back: .02 }); adMats.push(m); return m; };
export const signUV = i => i < 24 ? [i % 4 / 4, 1 - ((i >> 2) + 1) / 8, .25, .125] : [(i - 24) % 2 / 2, 1 - (7 + (i - 24 >> 1)) / 8, .5, .125];

/* ---------- sky ---------- */
export function makeSky() {
  const m = new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false, depthTest: true, toneMapped: LITE,
    vertexShader: 'varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}',
    fragmentShader: `varying vec3 d;uniform vec3 uZenith,uHorizon;uniform sampler2D uNoise,uAir,uCloudA,uCloudB;uniform float uLamp,uAirK,uCloudK;${FOG_GLSL}
    void main(){vec3 v=normalize(d);float y=max(v.y,0.),mu=dot(v,uSunDir),s=max(mu,0.);
      vec3 c=mix(uHorizon,uZenith,pow(smoothstep(0.,.62,y),.62));float e=sqrt(y)*.984+.008;
      vec3 ray=texture2D(uAir,vec2(e,.25)).rgb,mie=texture2D(uAir,vec2(e,.75)).rgb;
      vec3 atm=ray*(.0597*(1.+mu*mu)+.045)+mie*(.0205*(1.+mu*mu)/pow(max(1.5776-1.52*mu,.001),1.5)+.02);
      c=mix(c+uSunCol*.05*pow(s,4.),atm*22.,uAirK);c+=uSunCol*(.10*pow(s,28.)+.45*pow(s,300.));
      vec2 q=vec2(atan(v.x,abs(v.z))/3.14159+.5,pow(max(0.,(y-.02)/.98),.588));vec4 w=${LITE ? 'texture2D(uCloudB,q)' : 'mix(texture2D(uCloudA,q),texture2D(uCloudB,q),uCloudK)'};w.rg*=w.rg;
      float ph=.30+.30*pow(s,3.)+1.5*pow(s,14.),a=w.a*smoothstep(.015,.12,y);
      vec3 cc=uSunCol*w.r*ph+(uZenith*.62+uHorizon*.34)*w.g;cc=mix(cc,c*max(w.a,.001),.55*exp(-y*9.));
      c=c*(1.-a)+cc*smoothstep(.015,.12,y);
      c+=uSunCol*18.*(1.-a)*(uLamp>0.?smoothstep(.9990,.9993,s)*.5:smoothstep(.99965,.99988,s));
      if(uLamp>0.){vec3 g=v*150.,i=floor(g);float h=fract(sin(dot(i,vec3(12.9898,78.233,37.719)))*43758.5453);c+=vec3(.75,.85,1.)*step(.994,h)*smoothstep(.34,.05,length(fract(g)-.5))*fract(h*913.)*smoothstep(.06,.3,y)*(1.-a);}
      c=mix(fogColor2(v),c,smoothstep(-.01,.16,v.y));gl_FragColor=vec4(c,1.);
      ${LITE ? '#include <tonemapping_fragment>\n#include <colorspace_fragment>' : ''}
    }`
  });
  const s = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 32), m); s.frustumCulled = false; s.renderOrder = 10; return s;
}

// golden hour (0) to maghrib (1), linear colours
const DAY = { sore: [
  { el: 14.5, sun: [6.2, 4.0, 2.15], zen: [.13, .29, .60], hor: [1.0, .70, .43], fog: [.66, .50, .38], hemi: 1.0, env: 1.0 },
  { el: 8.5, sun: [5.6, 2.75, 1.05], zen: [.12, .19, .47], hor: [1.05, .50, .24], fog: [.56, .34, .24], hemi: .82, env: .9 },
  { el: 4.2, sun: [3.4, 1.15, .42], zen: [.075, .095, .30], hor: [.88, .30, .17], fog: [.33, .18, .19], hemi: .62, env: .85 },
  { el: 1.2, sun: [1.5, .42, .22], zen: [.035, .05, .19], hor: [.52, .17, .17], fog: [.15, .095, .15], hemi: .5, env: .85 }],
// before dawn: the "sun" is the moon, the horizon warms up towards imsak
sahur: [
  { el: 17, sun: [.36, .47, .76], zen: [.010, .020, .060], hor: [.036, .056, .122], fog: [.017, .027, .056], hemi: .75, env: .55 },
  { el: 16, sun: [.36, .46, .73], zen: [.011, .022, .066], hor: [.044, .063, .132], fog: [.020, .030, .061], hemi: .75, env: .55 },
  { el: 14.5, sun: [.38, .46, .70], zen: [.017, .032, .095], hor: [.130, .115, .190], fog: [.040, .044, .080], hemi: .85, env: .65 },
  { el: 13, sun: [.42, .47, .70], zen: [.034, .058, .150], hor: [.420, .250, .230], fog: [.110, .085, .115], hemi: 1.0, env: .8 }] };
export function setTimeOfDay(t, L, day = 'sore') {
  const K = DAY[day], dark = day === 'sahur'; U.uLamp.value = dark ? 1 : 0;
  const f = clamp(t) * 3, i = Math.min(2, f | 0), k = f - i, a = K[i], b = K[i + 1], m = (p, q) => p.map((v, j) => lerp(v, q[j], k));
  const el = lerp(a.el, b.el, k) * Math.PI / 180;
  U.uSunDir.value.set(dark ? -.2 : .17, Math.tan(el), -1).normalize();
  U.uSunCol.value.setRGB(...m(a.sun, b.sun), THREE.LinearSRGBColorSpace); U.uZenith.value.setRGB(...m(a.zen, b.zen), THREE.LinearSRGBColorSpace);
  U.uHorizon.value.setRGB(...m(a.hor, b.hor), THREE.LinearSRGBColorSpace); U.uFogCol.value.setRGB(...m(a.fog, b.fog), THREE.LinearSRGBColorSpace);
  air(el); U.uAirK.value = dark ? 0 : .3;
  const night = dark ? .8 : smooth(.35, .95, t);
  if (L) {
    L.sun.color.copy(U.uSunCol.value); L.hemi.intensity = lerp(a.hemi, b.hemi, k) * (LITE ? 2.4 : 1); L.hemi.color.copy(U.uZenith.value).lerp(U.uHorizon.value, .45).multiplyScalar(1.5); L.hemi.groundColor.copy(U.uHorizon.value).multiplyScalar(.32);
    L.envI = lerp(a.env, b.env, k);
  }
  if (MAT.glow) {
    MAT.glow.color.setScalar(1.6 + night * 4.2); MAT.sign.emissiveIntensity = .08 + night * .5; for (const m of adMats) m.emissiveIntensity = .3 + night * .4;
    for (let q = 0; q < 3; q++) MAT['fac' + q].emissiveIntensity = .35 + night * 1.7;
  }
  return night;
}

/* ---------- post chain: bloom, sun shafts, speed blur, grade ---------- */
export class Post {
  constructor(r) {
    this.r = r; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.scene = new THREE.Scene();
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.q.frustumCulled = false; this.scene.add(this.q);
    const M = (u, f) => new THREE.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'varying vec2 v;' + f });
    const t = () => ({ value: null });
    this.down = M({ t: t(), px: { value: new THREE.Vector2() }, first: { value: 0 } }, `uniform sampler2D t;uniform vec2 px;uniform float first;
      vec3 s(vec2 o){vec3 c=min(texture2D(t,v+o*px).rgb,vec3(24.));if(first>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(.95,2.6,l);c/=1.+l*.06;}return c;}
      void main(){gl_FragColor=vec4(s(vec2(0.))*.25+(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125+(s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,-2.))+s(vec2(0.,2.)))*.0625,1.);}`);
    this.up = M({ t: t(), b: t(), px: { value: new THREE.Vector2() } }, `uniform sampler2D t,b;uniform vec2 px;
      void main(){vec3 c=vec3(0.);for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){float w=(x==0?2.:1.)*(y==0?2.:1.);c+=texture2D(t,v+vec2(x,y)*px).rgb*w;}gl_FragColor=vec4(c/16.*.85+texture2D(b,v).rgb,1.);}`);
    this.rays = M({ t: t(), sun: { value: new THREE.Vector2() }, k: { value: 1 } }, `uniform sampler2D t;uniform vec2 sun;uniform float k;
      void main(){vec2 d=(sun-v)/26.*.85;float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);vec2 p=v+d*j;vec3 c=vec3(0.);float w=1.;for(int i=0;i<26;i++){c+=min(texture2D(t,p).rgb,vec3(3.))*w;w*=.955;p+=d;}gl_FragColor=vec4(c/26.*k,1.);}`);
    this.fin = M({ t: t(), bl: t(), ry: t(), dep: t(), pj: { value: new THREE.Matrix4() }, pi: { value: new THREE.Matrix4() }, mv: { value: new THREE.Vector3() }, blur: { value: 0 }, time: U.uTime, asp: { value: 1 }, ce: { value: new THREE.Vector2(.5, .56) }, dusk: { value: 0 }, hit: { value: 0 }, aa: { value: 0 }, px: { value: new THREE.Vector2() } }, `uniform sampler2D t,bl,ry,dep;uniform mat4 pj,pi;uniform vec3 mv;uniform float blur,time,asp,dusk,hit,aa;uniform vec2 ce,px;
      vec3 q(vec2 p){vec3 c=texture2D(t,p).rgb;return c/(1.+max(c.r,max(c.g,c.b)));}
      vec3 edge(){const vec3 L=vec3(.3,.59,.11);vec3 m=q(v),A=q(v+vec2(-.75,-.75)*px),B=q(v+vec2(.75,-.75)*px),C=q(v+vec2(-.75,.75)*px),D=q(v+vec2(.75,.75)*px),s=m-(A+B+C+D)*.25;float a=dot(A,L),b=dot(B,L),c=dot(C,L),d=dot(D,L),e=dot(m,L),lo=min(e,min(min(a,b),min(c,d))),hi=max(e,max(max(a,b),max(c,d)));
        if(hi-lo>max(.02,hi*.09)){vec2 g=vec2(c+d-a-b,a+c-b-d);g=clamp(g/(min(abs(g.x),abs(g.y))+max((a+b+c+d)*.03,.002)),-6.,6.)*px;vec3 n=.5*(q(v-g/6.)+q(v+g/6.)),w=n*.5+.25*(q(v-g*.5)+q(v+g*.5));float k=dot(w,L);m=(k<lo||k>hi)?n:w;}m=clamp(m+clamp(s*.9,-.09,.09),0.,.995);return m/max(1.-max(m.r,max(m.g,m.b)),.004);}
      vec3 aces(vec3 x){x*=.62;return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
      void main(){vec2 o=v-ce;float e=length(o*vec2(1.,.72));vec3 c;
        // Each pixel is smeared along its own path while the shutter is open: near things a lot, far things and the sky not at all.
        vec2 dv=vec2(0.);float me=texture2D(t,v).a,j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;
        if(blur>.01&&me>.5){float z=texture2D(dep,v).r;vec2 n=v+o*.03*j;if(texture2D(t,n).a>.5)z=min(z,texture2D(dep,n).r);
          vec4 p=pi*vec4(v*2.-1.,z*2.-1.,1.);vec4 q0=pj*vec4(p.xyz/p.w+mv,1.);dv=(v-(q0.xy/q0.w*.5+.5))*blur*smoothstep(.04,.34,e);dv*=min(1.,.06/max(length(dv),1e-5));}
        if(length(dv)>.0016){c=vec3(0.);float w=0.;for(int i=0;i<10;i++){vec4 s=texture2D(t,v+dv*((float(i)+.5+j)/10.-.5));float k=clamp(s.a,.002,1.);c+=min(s.rgb,vec3(14.))*k;w+=k;}c/=w;}
        else c=aa>.5?edge():texture2D(t,v).rgb;
        c+=texture2D(bl,v).rgb*.13+texture2D(ry,v).rgb*.34;
        c*=1.-.42*smoothstep(.35,.95,length(o*vec2(.95,1.05)));
        c=aces(c*mix(1.12,1.4,dusk));float l=dot(c,vec3(.2126,.7152,.0722));
        c=mix(c,c*vec3(.93,1.,1.08),(1.-smoothstep(0.,.45,l))*.7);c=mix(vec3(l),c,1.14);c=mix(c,c*c*(3.-2.*c),.32);
        c=mix(c,vec3(l*.9,l*.35,l*.3),hit*.45*smoothstep(.15,.7,e));
        c=mix(12.92*c,1.055*pow(max(c,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,c));
        c+=(fract(sin(dot(gl_FragCoord.xy+fract(time)*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.022;
        gl_FragColor=vec4(c,1.);}`);
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); this.black.needsUpdate = true; this.v = new THREE.Vector3();
  }
  size(w, h, msaa) {
    this.rt?.depthTexture.dispose(); this.rt?.dispose(); this.mip?.forEach(m => m.dispose()); this.ryT?.dispose();
    const o = { type: THREE.HalfFloatType, depthBuffer: false }; this.w = w; this.h = h;
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: msaa, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) }); this.mip = [];
    for (let i = 1; i <= 6; i++) this.mip.push(new THREE.WebGLRenderTarget(Math.max(2, w >> i), Math.max(2, h >> i), o));
    this.ups = this.mip.slice(0, 5).map(m => m.clone()); this.ryT = new THREE.WebGLRenderTarget(Math.max(2, w >> 2), Math.max(2, h >> 2), o); this.fin.uniforms.asp.value = w / h; this.fin.uniforms.aa.value = msaa ? 0 : 1; this.fin.uniforms.px.value.set(1 / w, 1 / h);
  }
  pass(m, to) { this.q.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }
  render(scene, cam, { blur = 0, speed = 0, rays = true, dusk = 0, hit = 0 }) {
    const r = this.r; r.setRenderTarget(this.rt); r.render(scene, cam);
    let src = this.rt.texture, sw = this.w, sh = this.h, d = this.down.uniforms;
    this.mip.forEach((m, i) => { d.t.value = src; d.px.value.set(1 / sw, 1 / sh); d.first.value = i ? 0 : 1; this.pass(this.down, m); src = m.texture; sw = m.width; sh = m.height; });
    const u = this.up.uniforms; let hi = this.mip[5];
    for (let i = 4; i >= 0; i--) { u.t.value = hi.texture; u.b.value = this.mip[i].texture; u.px.value.set(1 / hi.width, 1 / hi.height); this.pass(this.up, this.ups[i]); hi = this.ups[i]; }
    const p = this.v.copy(U.uSunDir.value).multiplyScalar(300).add(cam.position).project(cam), f = this.fin.uniforms;
    const vis = p.z < 1 ? clamp(1.6 - Math.max(Math.abs(p.x), Math.abs(p.y)) * .7) : 0;
    if (rays && vis > 0) { const y = this.rays.uniforms; y.t.value = this.mip[1].texture; y.sun.value.set(p.x * .5 + .5, p.y * .5 + .5); y.k.value = vis; this.pass(this.rays, this.ryT); f.ry.value = this.ryT.texture; } else f.ry.value = this.black;
    f.t.value = this.rt.texture; f.bl.value = hi.texture; f.blur.value = blur; f.dep.value = this.rt.depthTexture; f.pj.value.copy(cam.projectionMatrix); f.pi.value.copy(cam.projectionMatrixInverse); f.mv.value.set(0, 0, -speed / 58).transformDirection(cam.matrixWorldInverse).multiplyScalar(speed / 58); f.dusk.value = dusk; f.hit.value = hit; this.pass(this.fin, null);
  }
}

/* ---------- planar reflection for the wet road ---------- */
export class Mirror {
  constructor(r) { this.r = r; this.c = new THREE.PerspectiveCamera(); this.m = new THREE.Matrix4(); this.n = new THREE.Vector3(0, 1, 0); this.f = new THREE.Vector3(); }
  size(w, h) { this.rt?.dispose(); this.rt = new THREE.WebGLRenderTarget(Math.max(2, w | 0), Math.max(2, h | 0), { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); }
  render(scene, cam) {
    const v = this.c, p = cam.position; v.position.set(p.x, -p.y, p.z); cam.getWorldDirection(this.f); this.f.y *= -1;
    v.up.set(0, 1, 0).applyQuaternion(cam.quaternion).reflect(this.n); v.lookAt(this.f.add(v.position));
    v.near = cam.near; v.far = 170; v.projectionMatrix.copy(cam.projectionMatrix); v.projectionMatrixInverse.copy(cam.projectionMatrixInverse); v.updateMatrixWorld(); v.matrixWorldInverse.copy(v.matrixWorld).invert();
    U.uReflM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    U.uRefl.value = null; this.r.setRenderTarget(this.rt); this.r.render(scene, v); U.uRefl.value = this.rt.texture;
  }
}
