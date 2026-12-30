// All sound is synthesised: rebana rhythm, plucked melody, effects and the bedug at maghrib.
let A, out, mus, noise, timer, step = 0, next = 0, on = true, bpm = 112;
export const tempo = k => { bpm = 112 + 30 * k; }; // the music speeds up with the runner
export function initAudio() {
  if (A) { A.resume(); return; }
  try { A = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  const cp = A.createDynamicsCompressor(); cp.connect(A.destination); out = A.createGain(); out.gain.value = on ? .8 : 0; out.connect(cp); mus = A.createGain(); mus.gain.value = .32; mus.connect(out);
  noise = A.createBuffer(1, A.sampleRate, A.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export const setSound = v => { on = v; if (out) out.gain.setTargetAtTime(v ? .8 : 0, A.currentTime, .03); };
export const hold = v => { if (A) v ? A.suspend() : A.resume(); };
const tone = (f, t, d, g, type = 'sine', f2 = f, to = out) => { const o = A.createOscillator(), v = A.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + d); v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + .004); v.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(v).connect(to); o.start(t); o.stop(t + d + .02); };
const hiss = (t, d, g, f, q = 1, to = out, type = 'bandpass') => { const s = A.createBufferSource(), b = A.createBiquadFilter(), v = A.createGain(); s.buffer = noise; b.type = type; b.frequency.value = f; b.Q.value = q; v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(b).connect(v).connect(to); s.start(t, Math.random() * .5, d + .02); };
const fx = {
  step: t => { hiss(t, .07, .07, 900 + Math.random() * 500, .8); tone(95, t, .06, .1, 'sine', 55); },
  good: (t, n = 0) => { const f = 659 * Math.pow(2, Math.min(n, 9) / 12); tone(f, t, .16, .16, 'triangle'); tone(f * 1.5, t + .06, .26, .15, 'triangle'); },
  meh: t => tone(420, t, .12, .1, 'triangle', 380), bad: t => { tone(180, t, .28, .16, 'sawtooth', 90); hiss(t, .15, .1, 500); },
  jump: t => hiss(t, .22, .09, 1400, .7), slide: t => hiss(t, .5, .13, 700, .6), lane: t => hiss(t, .12, .05, 2000, .8),
  hit: t => { tone(130, t, .35, .5, 'sine', 42); hiss(t, .25, .35, 420, .5); hiss(t + .08, .3, .12, 2600, 2); }, full: t => [0, 4, 7, 12, 16].forEach((s, i) => tone(523 * Math.pow(2, s / 12), t + i * .08, .4, .13, 'triangle')),
  horn: t => { tone(440, t, .13, .07, 'square'); tone(440, t + .19, .2, .07, 'square'); }, tick: t => tone(1250, t, .05, .1, 'square'),
  imsak: t => { for (const d of [0, 1.7, 3.4]) { tone(420, t + d, .9, .16, 'triangle', 640); tone(640, t + d + .85, .8, .16, 'triangle', 420); } },
  tok: t => { for (const d of [0, .16, .32, .56, .72]) { tone(820, t + d, .07, .2, 'triangle', 610); hiss(t + d, .03, .12, 1500, 3); } },
  bedug: t => { for (const d of [0, .85, 1.7, 2.3, 2.75, 3.1, 3.4, 3.65, 3.85, 4.0, 4.9]) { tone(78, t + d, .95, .8, 'sine', 48); tone(150, t + d, .16, .25, 'sine', 70); hiss(t + d, .05, .2, 260, .7); } },
};
export const play = (n, a) => { if (A && on) fx[n](A.currentTime + .005, a); };
const MEL = [0, -1, 7, -1, 8, 7, -1, 5, 4, -1, 5, -1, 4, 1, 0, -1, 0, -1, 4, 5, 7, -1, 8, -1, 10, 8, 7, -1, 5, 4, 1, -1], DUM = 'D..tD.t.D.Dt..t.', KEN = 'k.kk.k..k.kk.kk.', BASS = [0, 0, -2, 0];
export function music(play, night) { // the night map swaps the melody for bamboo drums and crickets
  clearInterval(timer); if (!play || !A) return; next = A.currentTime + .1;
  timer = setInterval(() => {
    if (A.state !== 'running') return; if (next < A.currentTime) next = A.currentTime + .05;
    while (next < A.currentTime + .18) {
      const t = next, c = night ? '' : DUM[step % 16], bar = step >> 4; if (c === 'D') { tone(105, t, .22, .75, 'sine', 62, mus); hiss(t, .03, .15, 300, 1, mus); } if (c === 't') hiss(t, .06, .5, 2300, 1.6, mus); if (step % 2) hiss(t, .03, .1, 7000, 2, mus, 'highpass');
      if (night) { if (KEN[step % 16] === 'k') { const f = step % 16 % 5 ? 700 : 930; tone(f, t, .08, .34, 'triangle', f * .76, mus); hiss(t, .02, .12, 1600, 3, mus); } if (step % 16 === 0) tone(92, t, .24, .5, 'sine', 58, mus); if (step % 8 > 5) tone(4300, t, .05, .035, 'sine', 4250, mus); }
      const m = night && bar % 4 < 2 ? -1 : MEL[step % 32]; if (m >= 0 && bar % 8 !== 7) { const f = 293.7 * Math.pow(2, m / 12); tone(f, t, .34, .22, 'triangle', f, mus); tone(f * 2, t, .1, .06, 'sawtooth', f * 2, mus); if (bar % 8 > 3) tone(f * 2.003, t + .02, .26, .08, 'triangle', f * 2, mus); }
      if (step % 8 === 0) tone(73.4 * Math.pow(2, BASS[bar % 4] / 12), t, .5, .4, 'triangle', 73, mus); step++; next += 60 / bpm / 4;
    }
  }, 60);
}
