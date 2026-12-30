import * as THREE from 'three';

// GPU particles: every position is a function of time and a few random numbers in the vertex shader, so the CPU uploads nothing per frame.
const rand = (n, k) => { const a = new Float32Array(n * k); let z = 77; for (let i = 0; i < a.length; i++) { z = z * 16807 % 2147483647; a[i] = z / 2147483647; } return a; };
const quads = (n, attr) => { const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.attributes.position = q.attributes.position; for (const k in attr) g.setAttribute(k, new THREE.InstancedBufferAttribute(attr[k][0], attr[k][1])); g.instanceCount = n; return g; };
const LIGHT = 'uniform vec3 uSunDir,uSunCol,uZenith,uHorizon;uniform float uTime,uLamp;float hg(float m){return .0796*.51/pow(1.49-1.4*m,1.5);}vec3 wrap(vec3 p,vec3 o,vec3 b){return mod(p-o+b*.5,b)-b*.5+o;}\n';

export function makeParticles(U, lite, dens, market, H) { // market: start and end of the food street in metres
  const g = new THREE.Group(), end = lite ? '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n' : '';
  const add = (geo, vs, fs, o = {}) => { const m = new THREE.ShaderMaterial({ uniforms: { ...U, uH: H, uMk: { value: new THREE.Vector2(...market) } }, vertexShader: LIGHT + 'uniform float uH;uniform vec2 uMk;' + vs, fragmentShader: LIGHT + fs.replace('END', end), transparent: true, depthWrite: false, toneMapped: lite, ...o }), q = o.points ? new THREE.Points(geo, m) : new THREE.Mesh(geo, m); q.frustumCulled = false; q.layers.set(1); q.renderOrder = 12; g.add(q); return q; };
  { // dust in the light, brightest towards the sun or moon
    const n = Math.round((lite ? 90 : 620) * dens), geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(rand(n, 3), 3)); geo.setAttribute('w', new THREE.BufferAttribute(rand(n, 1), 1));
    const q = new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: { ...U, uH: H }, transparent: true, depthWrite: false, toneMapped: lite, blending: THREE.AdditiveBlending, premultipliedAlpha: true,
      vertexShader: LIGHT + `uniform float uH;attribute float w;varying vec3 c;void main(){vec3 B=vec3(20.,7.,44.),t=vec3(sin(uTime*.35+w*40.)*.7,uTime*(.05+.1*w)+sin(uTime*.6+w*70.)*.2,uTime*.3);
        vec3 p=wrap(position*B+t,vec3(cameraPosition.x,3.5,cameraPosition.z-21.),B);vec4 m=viewMatrix*vec4(p,1.);float d=length(m.xyz);gl_Position=projectionMatrix*m;gl_PointSize=clamp((.014+.022*w*w)*uH/d,1.2,8.);
        vec3 v=normalize(p-cameraPosition);c=(uSunCol*(.07+1.3*hg(dot(v,uSunDir)))+uLamp*vec3(1.,.72,.45)*.22)*smoothstep(1.2,3.,d)*smoothstep(42.,24.,d)*(.45+.55*sin(uTime*(1.+w*2.)+w*90.));}`,
      fragmentShader: `varying vec3 c;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(max(c,0.)*smoothstep(.5,.05,r),0.);${end}}` })); q.frustumCulled = false; q.layers.set(1); q.renderOrder = 13; g.add(q);
  }
  { // leaves from the street trees, none in the food street
    const n = Math.round((lite ? 22 : 80) * dens);
    add(quads(n, { a: [rand(n, 4), 4] }), `attribute vec4 a;varying vec3 c;void main(){vec3 B=vec3(22.,8.5,52.);float s=uTime*(1.3+a.w)+a.x*50.;vec3 o=wrap(a.xyz*B+vec3(sin(s)*.8,-uTime*(.75+.5*a.w),uTime*.5),vec3(cameraPosition.x,4.2,cameraPosition.z-24.),B);
        float z=-o.z,k=(1.-step(uMk.x-8.,z)*step(z,uMk.y+8.))*smoothstep(1.5,4.,length(o-cameraPosition));vec2 q=position.xy*vec2(.075,.15)*(.8+a.w*.7)*k;q.x*=1.-abs(position.y)*1.6;float e=s*1.7,f=s*1.1+a.y*9.;
        vec3 n=vec3(sin(e)*cos(f),cos(e),sin(e)*sin(f)),u=normalize(cross(n,vec3(.3,.1,1.))),w=cross(n,u);gl_Position=projectionMatrix*viewMatrix*vec4(o+u*q.x+w*q.y,1.);
        c=mix(vec3(.20,.24,.05),vec3(.50,.27,.05),a.z)*(uHorizon*.55+uZenith*.4+uSunCol*(.05+.12*abs(dot(n,uSunDir)))+uLamp*vec3(1.,.66,.34)*.5);}`, `varying vec3 c;void main(){gl_FragColor=vec4(c,1.);END}`, { side: THREE.DoubleSide, transparent: false, depthWrite: true });
  }
  { // steam from the stalls, drifting out from under the awnings
    const slots = lite ? 4 : dens < 1 ? 9 : 12, n = slots * 2 * 4, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = i >> 3; a[i * 3 + 1] = i >> 2 & 1; a[i * 3 + 2] = i & 3; }
    add(quads(n, { a: [a, 3] }), `attribute vec3 a;varying vec2 u;varying vec4 c;varying float r;float h1(float x){return fract(sin(x*91.7)*43758.5);}void main(){float s=floor(-cameraPosition.z/6.5)+a.x,h=h1(s*2.+a.y),z=(s+h*.6)*6.5,p=fract(uTime*(.28+.1*h)+a.z*.25+h);
        float on=step(uMk.x+6.,z)*step(z,uMk.y-6.)*step(.35,h1(s*5.3+a.y));vec3 o=vec3((a.y*2.-1.)*(5.1+h*.35-p*1.)+sin(uTime*.8+s+p*3.)*.16*p,1.05+p*2.1,-z);vec4 m=viewMatrix*vec4(o,1.);float d=-m.z;m.xy+=position.xy*vec2(1.,1.5)*(.55+p*1.35)*on;gl_Position=projectionMatrix*m;u=position.xy*2.;r=h*9.+a.z;
        c=vec4(uHorizon*.95+uZenith*.7+uSunCol*(.14+.8*hg(dot(normalize(o-cameraPosition),uSunDir)))+uLamp*vec3(1.,.72,.45)*.55,.34*smoothstep(0.,.35,p)*(1.-p)*smoothstep(3.,7.,d)*smoothstep(80.,45.,d));}`,
      `uniform sampler2D uNoise;varying vec2 u;varying vec4 c;varying float r;void main(){float n=texture2D(uNoise,u*vec2(.13,.08)+vec2(r,r-uTime*.05)).r,l=max(0.,1.-dot(u,u));float a=c.a*l*l*smoothstep(.34,.62,n)*1.5;if(a<.004)discard;gl_FragColor=vec4(c.rgb,a);END}`);
  }
  // dust kicked up by falls, landings and slides: one upload per burst
  const PN = 48, A = new Float32Array(PN * 4).fill(-99), V = new Float32Array(PN * 3); let i = 0, end2 = 0;
  const dust = add(quads(PN, { a: [A, 4], b: [V, 3] }), `attribute vec4 a;attribute vec3 b;varying vec2 u;varying vec4 c;varying float r;void main(){r=fract(a.w*7.3+b.x);float t=(uTime-a.w)/1.1,k=step(0.,t)*step(t,1.),e=1.-exp(-3.*t);vec3 o=a.xyz+b*e;vec4 m=viewMatrix*vec4(o,1.);m.xy+=position.xy*(.6+1.7*e)*k;gl_Position=projectionMatrix*m;u=position.xy*2.;
      c=vec4(vec3(.74,.62,.50)*(uHorizon*.7+uZenith*.55+uSunCol*(.06+.22*hg(dot(normalize(o-cameraPosition),uSunDir)))+uLamp*vec3(1.,.7,.4)*.35),.38*(1.-t)*(1.-t)*k);}`,
    `uniform sampler2D uNoise;varying vec2 u;varying vec4 c;varying float r;void main(){float n=texture2D(uNoise,u*.12+r).r,l=max(0.,1.-dot(u,u));float a=c.a*l*l*smoothstep(.30,.60,n)*1.5;if(a<.004)discard;gl_FragColor=vec4(c.rgb,a);END}`);
  const at = dust.geometry.attributes;
  return { group: g, tick(time) { dust.visible = time < end2; }, puff(x, y, z, n, time, push = 0) { for (let k = 0; k < n; k++) { const s = Math.random() * 6.283, r = .4 + Math.random() * .8; A.set([x + Math.cos(s) * .15, y + .12, z + Math.sin(s) * .15, time + Math.random() * .08], i * 4); V.set([Math.cos(s) * r, .15 + Math.random() * .45, Math.sin(s) * r - push], i * 3); i = (i + 1) % PN; } at.a.needsUpdate = at.b.needsUpdate = true; end2 = time + 1.3; } };
}
