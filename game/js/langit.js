import * as THREE from 'three';

/* ---------- atmospheric scattering ----------
   Rayleigh, Mie and ozone along each view elevation, with sunlight dimmed by the air it crossed first.
   The phase functions stay in the sky shader, so the table only depends on elevation: 64 texels, computed on the CPU. */
const N = 64, RE = 6360, TOP = 60, BR = [.0058, .0135, .0331], BM = .0045, BO = [.00065, .00188, .000085], HR = 8, HM = 1.2;
const data = new Uint16Array(N * 2 * 4), half = THREE.DataUtils.toHalfFloat;
export const airTex = new THREE.DataTexture(data, N, 2, THREE.RGBAFormat, THREE.HalfFloatType); airTex.minFilter = airTex.magFilter = THREE.LinearFilter;
const exit = (r, mu, R) => -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + R * R)), ozone = h => Math.max(0, 1 - Math.abs(h - 25) / 15);
function depth(h, mu, out) { // optical depth from height h to space
  const r = RE + h, L = exit(r, mu, RE + TOP), n = 10; let a = 0, b = 0, c = 0, t0 = 0;
  for (let i = 1; i <= n; i++) { const t1 = L * (i / n) ** 2, t = (t0 + t1) / 2, d = t1 - t0, q = Math.sqrt(r * r + t * t + 2 * r * t * mu) - RE; a += Math.exp(-q / HR) * d; b += Math.exp(-q / HM) * d; c += ozone(q) * d; t0 = t1; }
  out[0] = a; out[1] = b; out[2] = c;
}
let done = -9; const S = Array.from({ length: 25 }, () => [0, 0, 0]);
export function air(el) { // el: sun elevation in radians
  if (Math.abs(el - done) < .0008) return; done = el; const ms = Math.sin(el);
  S.forEach((o, i) => depth((i / 24) ** 2 * TOP, ms, o)); const st = h => { const f = Math.sqrt(Math.max(0, h) / TOP) * 24, i = Math.min(23, f | 0), k = f - i; return S[i].map((v, j) => v + (S[i + 1][j] - v) * k); };
  for (let i = 0; i < N; i++) {
    const mu = Math.max(.004, (i / (N - 1)) ** 2), L = exit(RE, mu, RE + TOP), R = [0, 0, 0], M = [0, 0, 0]; let a = 0, b = 0, c = 0, t0 = 0;
    for (let k = 1; k <= 20; k++) {
      const t1 = L * (k / 20) ** 2, t = (t0 + t1) / 2, d = t1 - t0, h = Math.sqrt(RE * RE + t * t + 2 * RE * t * mu) - RE, dr = Math.exp(-h / HR) * d, dm = Math.exp(-h / HM) * d; a += dr; b += dm; c += ozone(h) * d; const s = st(h);
      for (let j = 0; j < 3; j++) { const T = Math.exp(-BR[j] * (a + s[0]) - BM * 1.1 * (b + s[1]) - BO[j] * (c + s[2])); R[j] += T * dr * BR[j]; M[j] += T * dm * BM; } t0 = t1;
    }
    for (let j = 0; j < 3; j++) { data[i * 4 + j] = half(R[j]); data[(N + i) * 4 + j] = half(M[j]); } data[i * 4 + 3] = data[(N + i) * 4 + 3] = half(1);
  }
  airTex.needsUpdate = true;
}

/* ---------- volumetric clouds ----------
   A slab of 3D noise, marched towards the sky and again towards the sun. The result is a panorama of light, not of colour,
   so the time of day can change without marching again. The panorama is redrawn one tile per frame and then faded in. */
function noise3(n) {
  const H = new Float32Array(4096); let z = 11; for (let i = 0; i < 4096; i++) { z = z * 16807 % 2147483647; H[i] = z / 2147483647; }
  const h = (x, y, z, s) => H[(x * 73 + y * 179 + z * 283 + s * 947 + (x * y ^ z * 31)) & 4095], out = new Uint8Array(n * n * n * 4), w = v => v * v * (3 - 2 * v);
  const val = (x, y, z, p, s) => { const X = x * p, Y = y * p, Z = z * p, i = X | 0, j = Y | 0, k = Z | 0, u = w(X - i), v = w(Y - j), t = w(Z - k), I = (i + 1) % p, J = (j + 1) % p, K = (k + 1) % p, m = (a, b, f) => a + (b - a) * f; return m(m(m(h(i, j, k, s), h(I, j, k, s), u), m(h(i, J, k, s), h(I, J, k, s), u), v), m(m(h(i, j, K, s), h(I, j, K, s), u), m(h(i, J, K, s), h(I, J, K, s), u), v), t); };
  const cell = (x, y, z, p, s) => { const X = x * p, Y = y * p, Z = z * p, i = X | 0, j = Y | 0, k = Z | 0; let d = 9; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) { const I = (i + a + p) % p, J = (j + b + p) % p, K = (k + c + p) % p, A = i + a + h(I, J, K, s) - X, B = j + b + h(I, J, K, s + 1) - Y, C = k + c + h(I, J, K, s + 2) - Z; d = Math.min(d, A * A + B * B + C * C); } return 1 - Math.min(1, Math.sqrt(d)); };
  for (let c = 0, o = 0; c < n; c++) for (let b = 0; b < n; b++) for (let a = 0; a < n; a++, o += 4) {
    const x = a / n, y = b / n, z = c / n, f = val(x, y, z, 4, 1) * .53 + val(x, y, z, 8, 2) * .27 + val(x, y, z, 16, 3) * .13 + val(x, y, z, 32, 4) * .07;
    out[o] = f * 255; out[o + 1] = (cell(x, y, z, 4, 5) * .65 + cell(x, y, z, 8, 9) * .35) * 255; out[o + 2] = cell(x, y, z, 12, 13) * 255; out[o + 3] = 255;
  }
  const t = new THREE.Data3DTexture(out, n, n, n); t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
export class Clouds {
  constructor(r, U, lite) {
    this.r = r; this.U = U; this.lite = lite; const [w, h] = this.s = lite ? [512, 160] : [1024, 320], o = { depthBuffer: false, wrapS: THREE.ClampToEdgeWrapping };
    this.t = [0, 1].map(() => new THREE.WebGLRenderTarget(w, h, o)); this.tx = 16; this.ty = 8; this.i = 0; this.back = 1; this.fade = 1;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.scene = new THREE.Scene();
    this.m = new THREE.ShaderMaterial({
      uniforms: { n3: { value: noise3(lite ? 32 : 64) }, sun: { value: new THREE.Vector3() }, wind: { value: 0 }, cover: { value: .5 } }, depthTest: false, depthWrite: false, toneMapped: false, defines: { STEPS: lite ? 22 : 36, SUNS: lite ? 3 : 5 },
      vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: `precision highp sampler3D;varying vec2 v;uniform sampler3D n3;uniform vec3 sun;uniform float wind,cover;
      const float LO=1.5,HI=3.1;
      // textureLod only: a plain texture() call inside a loop that breaks early returns nothing on some Intel GPUs
      float dens(vec3 p,float fine){float h=(p.y-LO)/(HI-LO);if(h<0.||h>1.)return 0.;p.x+=wind;
        float big=textureLod(n3,p*vec3(0.085,0.034,0.085)+.37,0.).r,shape=textureLod(n3,p*vec3(0.255,0.289,0.255),0.).r*.55+textureLod(n3,p*0.510,0.).g*.45;
        float d=smoothstep(.40,.60,big+(cover-.5))*.55+shape-0.80;d-=.30*smoothstep(.3,1.,h)+.25*smoothstep(.16,0.,h);
        if(fine>.5&&d>-.1)d-=(1.-textureLod(n3,p*1.275,0.).b)*.16+(1.-textureLod(n3,p*3.570,0.).r)*.10-.08;return clamp(d*3.4,0.,1.);}
      void main(){float a=(v.x-.5)*3.14159,y=.02+.98*pow(v.y,1.7),q=sqrt(max(0.,1.-y*y));vec3 d=vec3(sin(a)*q,y,-cos(a)*q);
        float k=1./(y+.05),t0=LO*k,t1=min(HI*k,t0+16.),st=(t1-t0)/float(STEPS),T=1.,L=0.,A=0.,j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);vec3 s=normalize(vec3(sun.x,max(sun.y,.12),sun.z));
        for(int i=0;i<STEPS;i++){float t=t0+(float(i)+j)*st;vec3 p=vec3(d.x*t,mix(LO,HI,(t-t0)/(HI*k-t0)),d.z*t);float e=dens(p,1.);
          if(e>.004){float o=0.;for(int u=0;u<SUNS;u++){float g=.07+.13*float(u*u);o+=dens(p+s*g*1.6,0.)*(.12+.2*float(u));}
            float lit=.72*exp(-o*3.2)+.28*exp(-o*.7),x=exp(-e*st*5.5),w=T*(1.-x);L+=w*lit*(1.-.55*exp(-e*7.));A+=w*(.35+.65*(p.y-LO)/(HI-LO));T*=x;if(T<.02)break;}}
        gl_FragColor=vec4(sqrt(L),sqrt(A),0.,1.-T);}`,
    });
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.m); q.frustumCulled = false; this.scene.add(q);
  }
  draw(t, x, y, w, h) { const r = this.r, was = r.getRenderTarget(), u = this.m.uniforms; u.sun.value.copy(this.sun); u.wind.value = this.wind; t.scissorTest = true; t.scissor.set(x, y, w, h); r.setRenderTarget(t); r.render(this.scene, this.cam); r.setRenderTarget(was); }
  hold(time) { this.sun = this.U.uSunDir.value.clone(); this.wind = 2.2 + time * .008; }
  // whole sky at once, while loading or when the map changes
  bake(time = 0) { this.hold(time); const [w, h] = this.s; this.draw(this.t[0], 0, 0, w, h); this.i = 0; this.back = 1; this.fade = 1; this.U.uCloudA.value = this.U.uCloudB.value = this.t[0].texture; this.U.uCloudK.value = 1; }
  tick(time, dt) {
    if (this.lite) return; const U = this.U, [w, h] = this.s, n = this.tx * this.ty;
    if (this.fade < 1) { this.fade = Math.min(1, this.fade + dt / 2.5); U.uCloudK.value = this.fade; return; }
    if (!this.i) this.hold(time); const a = w / this.tx, b = h / this.ty; this.draw(this.t[this.back], this.i % this.tx * a, (this.i / this.tx | 0) * b, a, b);
    if (++this.i >= n) { this.i = 0; U.uCloudA.value = this.t[1 - this.back].texture; U.uCloudB.value = this.t[this.back].texture; this.fade = 0; U.uCloudK.value = 0; this.back = 1 - this.back; }
  }
}
