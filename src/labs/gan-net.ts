// Small batched dense networks with Adam and backpropagation down to the inputs, for the 2D GAN lab.
// Hidden layers use Leaky ReLU (slope 0.2, as in DCGAN's discriminator); the last layer is linear.

export function mulberry(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function gaussian(u: () => number) {
  return () => Math.sqrt(-2 * Math.log(u() || 1e-12)) * Math.cos(2 * Math.PI * u());
}

const SLOPE = 0.2;

export type Cache = { X: Float64Array; Z: Float64Array[]; A: Float64Array[]; B: number };
export type Grads = { gW: Float64Array[]; gb: Float64Array[] };

export class Net {
  sizes: number[];
  W: Float64Array[] = [];
  b: Float64Array[] = [];
  mW: Float64Array[] = []; vW: Float64Array[] = []; mb: Float64Array[] = []; vb: Float64Array[] = [];
  t = 0;

  constructor(sizes: number[], rand: () => number) {
    this.sizes = sizes;
    for (let l = 0; l < sizes.length - 1; l++) {
      const nin = sizes[l], nout = sizes[l + 1];
      const std = Math.sqrt(2 / ((1 + SLOPE * SLOPE) * nin));
      const W = new Float64Array(nin * nout);
      for (let i = 0; i < W.length; i++) W[i] = rand() * std;
      this.W.push(W); this.b.push(new Float64Array(nout));
      this.mW.push(new Float64Array(W.length)); this.vW.push(new Float64Array(W.length));
      this.mb.push(new Float64Array(nout)); this.vb.push(new Float64Array(nout));
    }
  }

  /** X is B rows of sizes[0] numbers. Returns the output (B × last size) and what backward needs. */
  forward(X: Float64Array, B: number): { out: Float64Array; cache: Cache } {
    const L = this.W.length;
    const Z: Float64Array[] = [], A: Float64Array[] = [X];
    let a = X;
    for (let l = 0; l < L; l++) {
      const nin = this.sizes[l], nout = this.sizes[l + 1], W = this.W[l], bias = this.b[l];
      const z = new Float64Array(B * nout);
      for (let r = 0; r < B; r++) {
        const ro = r * nout, ri = r * nin;
        for (let j = 0; j < nout; j++) z[ro + j] = bias[j];
        for (let i = 0; i < nin; i++) {
          const v = a[ri + i];
          if (v === 0) continue;
          const wi = i * nout;
          for (let j = 0; j < nout; j++) z[ro + j] += v * W[wi + j];
        }
      }
      Z.push(z);
      if (l < L - 1) {
        const h = new Float64Array(z.length);
        for (let k = 0; k < z.length; k++) h[k] = z[k] > 0 ? z[k] : SLOPE * z[k];
        A.push(h); a = h;
      } else { A.push(z); a = z; }
    }
    return { out: a, cache: { X, Z, A, B } };
  }

  /** dOut: gradient of the loss with respect to the output (B × last size). Returns parameter gradients and dX. */
  backward(cache: Cache, dOut: Float64Array): Grads & { dX: Float64Array } {
    const L = this.W.length, B = cache.B;
    const gW = this.W.map((w) => new Float64Array(w.length));
    const gb = this.b.map((b) => new Float64Array(b.length));
    let delta = dOut;
    for (let l = L - 1; l >= 0; l--) {
      const nin = this.sizes[l], nout = this.sizes[l + 1], W = this.W[l], a = cache.A[l];
      const gw = gW[l], gbl = gb[l];
      const prev = new Float64Array(B * nin);
      for (let r = 0; r < B; r++) {
        const ro = r * nout, ri = r * nin;
        for (let j = 0; j < nout; j++) gbl[j] += delta[ro + j];
        for (let i = 0; i < nin; i++) {
          const v = a[ri + i], wi = i * nout;
          let s = 0;
          for (let j = 0; j < nout; j++) { const d = delta[ro + j]; gw[wi + j] += v * d; s += W[wi + j] * d; }
          prev[ri + i] = s;
        }
      }
      if (l > 0) {
        const z = cache.Z[l - 1];
        for (let k = 0; k < prev.length; k++) if (z[k] <= 0) prev[k] *= SLOPE;
      }
      delta = prev;
    }
    return { gW, gb, dX: delta };
  }

  adam(g: Grads, lr: number, b1 = 0.5, b2 = 0.999) {
    this.t++;
    const c1 = 1 - b1 ** this.t, c2 = 1 - b2 ** this.t;
    const upd = (P: Float64Array, G: Float64Array, M: Float64Array, V: Float64Array) => {
      for (let i = 0; i < P.length; i++) {
        const gi = G[i];
        M[i] = b1 * M[i] + (1 - b1) * gi; V[i] = b2 * V[i] + (1 - b2) * gi * gi;
        P[i] -= (lr * (M[i] / c1)) / (Math.sqrt(V[i] / c2) + 1e-8);
      }
    };
    for (let l = 0; l < this.W.length; l++) { upd(this.W[l], g.gW[l], this.mW[l], this.vW[l]); upd(this.b[l], g.gb[l], this.mb[l], this.vb[l]); }
  }
}

// ---------- the GAN ----------

export type DataKind = 'anneau' | 'grille' | 'lunes' | 'gaussienne';
export type GLoss = 'nonsat' | 'minimax';

export const RING_R = 2;
export function modeCenters(kind: DataKind): [number, number][] {
  if (kind === 'anneau') return Array.from({ length: 8 }, (_, k) => [RING_R * Math.cos((k * Math.PI) / 4), RING_R * Math.sin((k * Math.PI) / 4)] as [number, number]);
  if (kind === 'grille') { const out: [number, number][] = []; for (const x of [-2, 0, 2]) for (const y of [-2, 0, 2]) out.push([x, y]); return out; }
  return [];
}

export function sampleData(kind: DataKind, n: number, rand: () => number, gauss: () => number, out = new Float64Array(2 * n)) {
  const centers = modeCenters(kind);
  for (let i = 0; i < n; i++) {
    let x = 0, y = 0;
    if (kind === 'anneau' || kind === 'grille') {
      const c = centers[Math.floor(rand() * centers.length)];
      x = c[0] + 0.1 * gauss(); y = c[1] + 0.1 * gauss();
    } else if (kind === 'lunes') {
      const t = Math.PI * rand();
      if (rand() < 0.5) { x = Math.cos(t) - 0.5; y = Math.sin(t) - 0.25; } else { x = 0.5 - Math.cos(t); y = 0.25 - Math.sin(t); }
      x = 1.6 * x + 0.06 * gauss(); y = 1.6 * y + 0.06 * gauss();
    } else { x = 1 + 0.5 * gauss(); y = -0.5 + 0.8 * gauss(); }
    out[2 * i] = x; out[2 * i + 1] = y;
  }
  return out;
}

/** Mean over the two coordinates of the standard deviation across the batch: the minibatch statistic given to D. */
export function batchStd(X: Float64Array, B: number) {
  let s = 0;
  const mu = [0, 0], sd = [0, 0];
  for (let d = 0; d < 2; d++) {
    let m = 0; for (let r = 0; r < B; r++) m += X[2 * r + d]; m /= B;
    let v = 0; for (let r = 0; r < B; r++) v += (X[2 * r + d] - m) ** 2; v /= B;
    mu[d] = m; sd[d] = Math.sqrt(v + 1e-8); s += sd[d] / 2;
  }
  return { s, mu, sd };
}

const softplus = (a: number) => (a > 0 ? a + Math.log1p(Math.exp(-a)) : Math.log1p(Math.exp(a)));
const sigmoid = (a: number) => 1 / (1 + Math.exp(-a));

export type GanConfig = { data: DataKind; loss: GLoss; lrD: number; lrG: number; kD: number; mbstd: boolean; batch: number; seed: number; hidden?: number };
export type GanStats = { it: number; lossD: number; lossG: number; dReal: number; dFake: number };

export class Gan {
  cfg: GanConfig;
  nz = 2;
  G: Net;
  D: Net;
  rand: () => number;
  gauss: () => number;
  it = 0;
  last: GanStats = { it: 0, lossD: 0, lossG: 0, dReal: 0.5, dFake: 0.5 };

  constructor(cfg: GanConfig) {
    this.cfg = cfg;
    this.rand = mulberry(cfg.seed);
    this.gauss = gaussian(this.rand);
    const h = cfg.hidden ?? 32;
    this.G = new Net([this.nz, h, h, 2], this.gauss);
    this.D = new Net([cfg.mbstd ? 3 : 2, h, h, 1], this.gauss);
  }

  noise(B: number) { const z = new Float64Array(B * this.nz); for (let i = 0; i < z.length; i++) z[i] = this.gauss(); return z; }

  /** D's input: the points, plus (with the minibatch statistic) the batch's spread as a third column. */
  dInput(X: Float64Array, B: number, s?: number) {
    if (!this.cfg.mbstd) return X;
    const v = s ?? batchStd(X, B).s;
    const I = new Float64Array(3 * B);
    for (let r = 0; r < B; r++) { I[3 * r] = X[2 * r]; I[3 * r + 1] = X[2 * r + 1]; I[3 * r + 2] = v; }
    return I;
  }

  /** Gradient of the loss with respect to the points, from the gradient with respect to D's input (through the spread). */
  dPoints(dI: Float64Array, X: Float64Array, B: number) {
    if (!this.cfg.mbstd) return dI;
    const { mu, sd } = batchStd(X, B);
    let ds = 0;
    for (let r = 0; r < B; r++) ds += dI[3 * r + 2];
    const dX = new Float64Array(2 * B);
    for (let r = 0; r < B; r++) for (let d = 0; d < 2; d++) dX[2 * r + d] = dI[3 * r + d] + ds * 0.5 * (X[2 * r + d] - mu[d]) / (B * sd[d]);
    return dX;
  }

  step() {
    const { batch: B, kD, lrD, lrG, loss } = this.cfg;
    let lossD = 0, dReal = 0, dFake = 0;
    // 1) discriminator steps: reals → 1, fakes → 0, fakes detached from G
    for (let k = 0; k < kD; k++) {
      const real = sampleData(this.cfg.data, B, this.rand, this.gauss);
      const fake = this.G.forward(this.noise(B), B).out;
      const fr = this.D.forward(this.dInput(real, B), B), ff = this.D.forward(this.dInput(fake, B), B);
      const dr = new Float64Array(B), df = new Float64Array(B);
      lossD = 0; dReal = 0; dFake = 0;
      for (let r = 0; r < B; r++) {
        const ar = fr.out[r], af = ff.out[r];
        lossD += (softplus(-ar) + softplus(af)) / B;
        const pr = sigmoid(ar), pf = sigmoid(af);
        dReal += pr / B; dFake += pf / B;
        dr[r] = (pr - 1) / B; df[r] = pf / B;
      }
      const g1 = this.D.backward(fr.cache, dr), g2 = this.D.backward(ff.cache, df);
      for (let l = 0; l < g1.gW.length; l++) { for (let i = 0; i < g1.gW[l].length; i++) g1.gW[l][i] += g2.gW[l][i]; for (let i = 0; i < g1.gb[l].length; i++) g1.gb[l][i] += g2.gb[l][i]; }
      this.D.adam(g1, lrD);
    }
    // 2) generator step through the updated D; only G's parameters move
    const z = this.noise(B);
    const g = this.G.forward(z, B);
    const fd = this.D.forward(this.dInput(g.out, B), B);
    const da = new Float64Array(B);
    let lossG = 0;
    for (let r = 0; r < B; r++) {
      const a = fd.out[r], p = sigmoid(a);
      if (loss === 'nonsat') { lossG += softplus(-a) / B; da[r] = (p - 1) / B; } // −ln D(G(z))
      else { lossG += -softplus(a) / B; da[r] = -p / B; } // ln(1 − D(G(z)))
    }
    const back = this.D.backward(fd.cache, da);
    const dX = this.dPoints(back.dX, g.out, B);
    this.G.adam(this.G.backward(g.cache, dX), lrG);
    this.it++;
    this.last = { it: this.it, lossD, lossG, dReal, dFake };
    return this.last;
  }

  /** n generated points (and the noise used, so the cloud can be followed from frame to frame). */
  generate(z: Float64Array, n: number) { return this.G.forward(z, n).out; }

  /** For each point: D(x), and the direction the generator's loss pushes it (−∂L_G/∂x). */
  verdict(X: Float64Array, n: number, s?: number) {
    const f = this.D.forward(this.dInput(X, n, s), n);
    const p = new Float64Array(n), da = new Float64Array(n);
    for (let r = 0; r < n; r++) { p[r] = sigmoid(f.out[r]); da[r] = this.cfg.loss === 'nonsat' ? p[r] - 1 : -p[r]; }
    const dI = this.D.backward(f.cache, da).dX;
    const w = this.cfg.mbstd ? 3 : 2;
    const push = new Float64Array(2 * n);
    for (let r = 0; r < n; r++) { push[2 * r] = -dI[w * r]; push[2 * r + 1] = -dI[w * r + 1]; }
    return { p, push };
  }
}

/** Modes of the ring or grid reached by at least 2 % of the generated points (within 3 standard deviations). */
export function modesCovered(kind: DataKind, X: Float64Array, n: number) {
  const centers = modeCenters(kind);
  if (!centers.length) return null;
  const counts = new Array(centers.length).fill(0);
  let good = 0;
  for (let r = 0; r < n; r++) {
    const x = X[2 * r], y = X[2 * r + 1];
    for (let k = 0; k < centers.length; k++) if ((x - centers[k][0]) ** 2 + (y - centers[k][1]) ** 2 < 0.09) { counts[k]++; good++; break; }
  }
  return { covered: counts.filter((c) => c >= 0.02 * n).length, total: centers.length, quality: good / n, counts };
}

/** Fréchet distance between the Gaussians fitted to two clouds (the FID formula, here on the raw coordinates). */
export function frechet(A: Float64Array, nA: number, B: Float64Array, nB: number) {
  const fit = (X: Float64Array, n: number) => {
    let mx = 0, my = 0;
    for (let r = 0; r < n; r++) { mx += X[2 * r]; my += X[2 * r + 1]; }
    mx /= n; my /= n;
    let a = 0, b = 0, c = 0;
    for (let r = 0; r < n; r++) { const dx = X[2 * r] - mx, dy = X[2 * r + 1] - my; a += dx * dx; b += dx * dy; c += dy * dy; }
    return { mx, my, a: a / n, b: b / n, c: c / n };
  };
  const p = fit(A, nA), q = fit(B, nB);
  // tr √(Σp Σq) for 2×2 matrices: √(tr M + 2 √det M), M = Σp Σq
  const m11 = p.a * q.a + p.b * q.b, m22 = p.b * q.b + p.c * q.c;
  const det = (p.a * p.c - p.b * p.b) * (q.a * q.c - q.b * q.b);
  const trSqrt = Math.sqrt(Math.max(0, m11 + m22 + 2 * Math.sqrt(Math.max(0, det))));
  return (p.mx - q.mx) ** 2 + (p.my - q.my) ** 2 + p.a + p.c + q.a + q.c - 2 * trSqrt;
}
