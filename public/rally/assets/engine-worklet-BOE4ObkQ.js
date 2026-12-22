// A simulated two-litre turbo four, computed sample by sample: four slightly uneven cylinders fire into one pipe, and the
// pressure wave travels back and forth in the exhaust. Runs in the audio thread; tools/enginetest.mjs renders the same code offline.
class Pipe { // closed at the valve, open at the far end: the wave comes back upside down and a little duller
  constructor(sr, len, c, refl, cut) { this.d = 2 * len / c * sr; this.b = new Float32Array(Math.ceil(this.d) + 4); this.i = 0; this.r = refl; this.k = 1 - Math.exp(-6.2832 * cut / sr); this.z = 0; }
  run(x) { const n = this.b.length; let p = this.i - this.d; if (p < 0) p += n; const j = p | 0, f = p - j, y = this.b[j] + (this.b[(j + 1) % n] - this.b[j]) * f; this.z += (y - this.z) * this.k; this.b[this.i] = x - this.r * this.z; this.i = (this.i + 1) % n; return this.z; }
}
class Res { // band-pass with a changeable centre
  constructor(sr, f, q) { this.sr = sr; this.a = this.b = 0; this.set(f, q); }
  set(f, q) { this.g = Math.tan(3.14159 * Math.min(f, this.sr * .45) / this.sr); this.q = 1 / q; this.h = 1 / (1 + this.g * (this.g + this.q)); }
  run(x) { const v3 = x - this.b, v1 = this.h * (this.a + this.g * v3), v2 = this.b + this.g * v1; this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b; return v1 * this.q; }
}
class EngineDSP {
  constructor(sr) {
    this.sr = sr; this.t = { rpm: 950, load: 0, speed: 0, stones: 0, wet: 0, gain: 1, hurt: 0 }; this.v = { ...this.t }; this.ph = 0; this.seed = 1994;
    this.main = new Pipe(sr, 2.9, 490, .62, 1500); this.tail = new Pipe(sr, .55, 460, .45, 4200);
    this.cy = [1, .80, 1.08, .72]; this.jit = [1, 1, 1, 1]; this.fired = [0, 0, 0, 0]; this.age = [9, 9, 9, 9]; this.pop = [0, 0, 0, 0]; this.off = [0, .25, .5, .75];
    this.body = new Res(sr, 105, 1.1); this.body2 = new Res(sr, 205, 1.3); this.rasp = new Res(sr, 900, .8); this.rasp2 = new Res(sr, 2100, 1.0); this.in1 = new Res(sr, 340, 2.2); this.in2 = new Res(sr, 780, 2.6); this.tick = new Res(sr, 4200, 2); this.hiss = new Res(sr, 5200, .9); this.flut = new Res(sr, 1700, 1.6);
    this.lp = this.lp2 = this.dc = this.dx = this.dc2 = this.dx2 = 0; this.spool = 0; this.heat = 0; this.fl = 0; this.fp = 0; this.w1 = this.w2 = this.w3 = this.wt = 0; this.lim = 0; this.bang = 0; this.last = 0; this.st = [0, 1, 2, 3, 4].map(i => ({ r: new Res(sr, 900 + i * 700, 9), e: 0 })); this.nl = 0;
  }
  rnd() { this.seed = (this.seed * 1664525 + 1013904223) | 0; return this.seed / 2147483648; }
  render(E, M) { // E: exhaust. M: intake, turbo, gears, stones
    const sr = this.sr, t = this.t, v = this.v, n = E.length, ks = 1 - Math.exp(-1 / (.014 * sr)), kl = 1 - Math.exp(-1 / (.022 * sr)), dt = 1 / sr;
    for (let i = 0; i < n; i++) {
      v.rpm += (t.rpm - v.rpm) * ks; v.load += (t.load - v.load) * kl; v.speed += (t.speed - v.speed) * ks; v.stones += (t.stones - v.stones) * kl; v.gain += (t.gain - v.gain) * kl; const ld = v.load, rpm = v.rpm, N = this.rnd();
      // rev limiter: cuts the spark in short bursts
      if (rpm > 7350 && this.lim <= 0) this.lim = .055; if (this.lim > 0) this.lim -= dt; const cut = this.lim > .024;
      const wob = 1 + .012 * this.nl * (rpm < 1600 ? 2.4 : .5); this.ph += rpm * wob / 120 * dt; if (this.ph >= 1) this.ph -= 1; const cyc = 120 / rpm; let ex = 0, inn = 0, gate = 0;
      const lift = ld < .12 && rpm > 2400;
      for (let c = 0; c < 4; c++) {
        let u = this.ph - this.off[c]; if (u < 0) u += 1;
        if (u < this.fired[c]) { const r = this.rnd(); this.nl += (this.rnd() - this.nl) * .3; this.jit[c] = 1 + r * (lift ? .55 : rpm < 1500 ? .22 : .09); if (lift && Math.abs(this.rnd()) < .035 + .26 * this.heat) { this.pop[c] = .8 + Math.abs(this.rnd()) * 1.6 * (.4 + this.heat); this.heat *= .90; this.onpop?.(this.pop[c]); } } this.fired[c] = u;
        const s = u * cyc, w = .00034 + .0052 * cyc, x = s / w, hot = cut ? .05 : (.20 + .16 * Math.max(0, 1 - rpm / 2600)) + .80 * Math.pow(ld, .8), A = hot * this.cy[c] * this.jit[c]; let p = 0;
        if (x < 12) { const b = x * Math.exp(1 - x); p = A * b * (1 + N * .50 * (.35 + ld)); gate += b * A; } if (u < .27) { const h = Math.sin(3.14159 * u / .27); p += A * h * h * .26; }
        if (this.pop[c] > .001) { p += this.pop[c] * (N * 1.5 + .45) * Math.exp(-s / .0042); if (s > .016) this.pop[c] = 0; }
        ex += p;
        let q = u + .5; if (q >= 1) q -= 1; if (q < .24) { const h = Math.sin(3.14159 * q / .24); inn -= h * h * (.3 + .7 * ld) * this.jit[c]; }
      }
      this.heat += ((ld > .5 ? Math.min(1, rpm / 5200) : 0) - this.heat) * dt * (ld > .5 ? 2.2 : 1.1);
      if (this.bang > .001) { ex += this.bang * (N + .8) * 2.6; this.bang *= Math.exp(-dt / .006); }
      // down the pipe, then out into the air (which passes the changes in pressure, not the steady flow)
      let y = this.main.run(ex) * 1.05 + ex * .34; y += .5 * this.tail.run(y); this.dc = y - this.dx + .9935 * this.dc; this.dx = y; y = this.dc; const dr = .7 + 2.3 * ld; y = Math.tanh(y * dr) / Math.pow(dr, .55);
      const fc = 1 - Math.exp(-6.2832 * (1300 + 2100 * ld * Math.min(1, rpm / 4200) + rpm * .08) * dt); this.lp += (y - this.lp) * fc; this.lp2 += (this.lp - this.lp2) * Math.min(1, fc * 1.9);
      // the weight of the sound follows the revs: one resonance on the firing note, one an octave below it
      if ((i & 63) === 0) { this.body.set(Math.max(52, rpm / 60), 1.0); this.body2.set(Math.max(80, rpm / 30), 1.1); }
      let o = this.lp2 * .42 + this.body.run(this.lp) * 1.6 + this.body2.run(this.lp) * 1.2 + (this.rasp.run(y) * 0.6 + this.rasp2.run(y) * 0.36) * (.55 + .45 * ld) * Math.min(1.2, .42 + rpm / 7600); if (v.hurt) o += N * gate * .12;
      E[i] = Math.tanh(o * .95) * .82 * v.gain * (.74 + .26 * Math.min(1, rpm / 5200));
      // turbo: spins up with the load, whistles, and flutters when the throttle snaps shut
      const want = ld * Math.min(1, Math.max(0, (rpm - 1700) / 2600)); this.spool += (want - this.spool) * dt * (want > this.spool ? 2.6 : 1.5); if (this.last > .55 && t.load < .3 && this.spool > .42 && this.fl <= 0) { this.fl = 1; this.fp = 0; } this.last = t.load; let m = 0;
      this.wt += (2400 + 4700 * this.spool) * dt; if (this.wt > 1) this.wt -= 1; m += Math.sin(6.2832 * this.wt) * .011 * this.spool * this.spool * (.4 + .6 * ld) + this.hiss.run(N) * .07 * this.spool * ld;
      if (this.fl > 0) { this.fl -= dt / .46; this.fp += (31 - 13 * (1 - this.fl)) * dt; const g = Math.max(0, Math.sin(6.2832 * this.fp)); m += this.flut.run(N) * g * g * this.fl * 1.15 * this.spool; if ((i & 63) === 0) this.flut.set(1250 + 900 * this.fl, 1.7); }
      // intake growl and valve gear
      m += (this.in1.run(inn) * .75 + this.in2.run(inn + N * ld * .22) * .55) * (.10 + .90 * ld) * .62; const vt = (this.ph * 8) % 1; m += this.tick.run(vt < .06 ? N : 0) * .07;
      // straight-cut gears: one note from the road speed, one from the engine
      this.w1 += v.speed * 46 * dt; if (this.w1 > 1) this.w1 -= 1; this.w2 += rpm / 60 * 17 * dt; if (this.w2 > 1) this.w2 -= 1; const gw = Math.min(1, v.speed / 16) * (.35 + .65 * Math.abs(ld - .15)); const a1 = 6.2832 * this.w1, a2 = 6.2832 * this.w2; m += (Math.sin(a1) + .45 * Math.sin(2 * a1 + .4) + .2 * Math.sin(3 * a1)) * .022 * gw + (Math.sin(a2) + .3 * Math.sin(2 * a2)) * .010 * gw;
      // stones against the floor and arches
      if (v.stones > .01 && Math.abs(N) < v.stones * 62 * dt) { const s = this.st[(Math.abs(this.rnd()) * 4.99) | 0]; s.e = (.15 + Math.pow(Math.abs(this.rnd()), 3)) * (.35 + .65 * v.stones); s.r.set(240 + Math.abs(this.rnd()) * 1500, 5 + Math.abs(this.rnd()) * 9); }
      for (const s of this.st) if (s.e > .0004) { m += s.r.run(this.rnd() * s.e) * 1.9; s.e *= 1 - dt * 210; } else s.r.run(0);
      this.dc2 = m - this.dx2 + .995 * this.dc2; this.dx2 = m; M[i] = Math.tanh(this.dc2) * v.gain;
    }
  }
}
globalThis.EngineDSP = EngineDSP;
if (typeof registerProcessor === 'function') registerProcessor('rally-engine', class extends AudioWorkletProcessor {
  constructor() { super({ numberOfInputs: 0 }); this.e = new EngineDSP(sampleRate); this.e.onpop = k => this.port.postMessage(k); this.port.onmessage = m => { if (m.data.bang) { this.e.bang = m.data.bang; this.e.onpop(m.data.bang * 1.5); } else Object.assign(this.e.t, m.data); }; }
  process(_, out) { const o = out[0]; this.e.render(o[0], o[1] || new Float32Array(o[0].length)); return true; }
});
