// A tiny multilayer perceptron with explicit backpropagation (no library), for the playground lab.
export type Act = 'relu' | 'tanh' | 'sigmoid' | 'lineaire';
export type OptKind = 'sgd' | 'momentum' | 'adam';

const actF: Record<Act, (z: number) => number> = {
  relu: (z) => (z > 0 ? z : 0),
  tanh: Math.tanh,
  sigmoid: (z) => 1 / (1 + Math.exp(-z)),
  lineaire: (z) => z,
};
// derivative expressed with the activation a = f(z) and z
const actD: Record<Act, (a: number, z: number) => number> = {
  relu: (_a, z) => (z > 0 ? 1 : 0),
  tanh: (a) => 1 - a * a,
  sigmoid: (a) => a * (1 - a),
  lineaire: () => 1,
};

export class MLP {
  sizes: number[];
  act: Act;
  W: Float64Array[] = [];
  b: Float64Array[] = [];
  mW: Float64Array[] = []; vW: Float64Array[] = []; mb: Float64Array[] = []; vb: Float64Array[] = [];
  t = 0;

  constructor(sizes: number[], act: Act, seed = 1) {
    this.sizes = sizes;
    this.act = act;
    let s = seed >>> 0;
    const u = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const n = () => Math.sqrt(-2 * Math.log(u() || 1e-12)) * Math.cos(2 * Math.PI * u());
    for (let l = 0; l < sizes.length - 1; l++) {
      const fanIn = sizes[l], fanOut = sizes[l + 1];
      const std = act === 'relu' ? Math.sqrt(2 / fanIn) : Math.sqrt(1 / fanIn); // He or Xavier/LeCun
      const W = new Float64Array(fanIn * fanOut);
      for (let i = 0; i < W.length; i++) W[i] = n() * std;
      this.W.push(W);
      this.b.push(new Float64Array(fanOut).fill(act === 'relu' ? 0.05 : 0));
      this.mW.push(new Float64Array(W.length)); this.vW.push(new Float64Array(W.length));
      this.mb.push(new Float64Array(fanOut)); this.vb.push(new Float64Array(fanOut));
    }
  }

  /** Forward pass on one example; returns the activations of every layer (last = probability). */
  forward(x: ArrayLike<number>) {
    const A: Float64Array[] = [Float64Array.from(x as any)];
    const Z: Float64Array[] = [];
    const L = this.W.length;
    for (let l = 0; l < L; l++) {
      const nin = this.sizes[l], nout = this.sizes[l + 1];
      const z = new Float64Array(nout);
      const a = A[l], W = this.W[l];
      for (let j = 0; j < nout; j++) {
        let s = this.b[l][j];
        for (let i = 0; i < nin; i++) s += a[i] * W[i * nout + j];
        z[j] = s;
      }
      Z.push(z);
      const out = new Float64Array(nout);
      const f = l === L - 1 ? actF.sigmoid : actF[this.act];
      for (let j = 0; j < nout; j++) out[j] = f(z[j]);
      A.push(out);
    }
    return { A, Z };
  }

  predict(x: ArrayLike<number>) { const { A } = this.forward(x); return A[A.length - 1][0]; }

  /** One mini-batch step: BCE loss on the logit, L2 penalty λ/2 Σ W², optimizer update. Returns the batch loss. */
  step(X: number[][], y: number[], opt: { kind: OptKind; lr: number; l2: number; beta?: number }) {
    const L = this.W.length;
    const gW = this.W.map((w) => new Float64Array(w.length));
    const gb = this.b.map((b) => new Float64Array(b.length));
    let loss = 0;
    const B = X.length;
    for (let e = 0; e < B; e++) {
      const { A, Z } = this.forward(X[e]);
      const p = A[L][0];
      const pc = Math.min(1 - 1e-12, Math.max(1e-12, p));
      loss += -(y[e] * Math.log(pc) + (1 - y[e]) * Math.log(1 - pc));
      let delta = new Float64Array([(p - y[e]) / B]);
      for (let l = L - 1; l >= 0; l--) {
        const nin = this.sizes[l], nout = this.sizes[l + 1];
        const a = A[l], W = this.W[l];
        for (let i = 0; i < nin; i++) for (let j = 0; j < nout; j++) gW[l][i * nout + j] += a[i] * delta[j];
        for (let j = 0; j < nout; j++) gb[l][j] += delta[j];
        if (l > 0) {
          const prev = new Float64Array(nin);
          for (let i = 0; i < nin; i++) {
            let s = 0;
            for (let j = 0; j < nout; j++) s += W[i * nout + j] * delta[j];
            prev[i] = s * actD[this.act](A[l][i], Z[l - 1][i]);
          }
          delta = prev;
        }
      }
    }
    let pen = 0;
    for (let l = 0; l < L; l++) for (let i = 0; i < this.W[l].length; i++) { gW[l][i] += opt.l2 * this.W[l][i]; pen += this.W[l][i] ** 2; }
    this.t++;
    const b1 = opt.kind === 'adam' ? 0.9 : opt.beta ?? 0.9, b2 = 0.999;
    const upd = (P: Float64Array, G: Float64Array, M: Float64Array, V: Float64Array) => {
      for (let i = 0; i < P.length; i++) {
        const g = G[i];
        if (opt.kind === 'sgd') P[i] -= opt.lr * g;
        else if (opt.kind === 'momentum') { M[i] = b1 * M[i] + g; P[i] -= opt.lr * M[i]; }
        else {
          M[i] = b1 * M[i] + (1 - b1) * g; V[i] = b2 * V[i] + (1 - b2) * g * g;
          const mh = M[i] / (1 - b1 ** this.t), vh = V[i] / (1 - b2 ** this.t);
          P[i] -= (opt.lr * mh) / (Math.sqrt(vh) + 1e-8);
        }
      }
    };
    for (let l = 0; l < L; l++) { upd(this.W[l], gW[l], this.mW[l], this.vW[l]); upd(this.b[l], gb[l], this.mb[l], this.vb[l]); }
    return loss / B + (opt.l2 / 2) * pen;
  }

  loss(X: number[][], y: number[]) {
    let s = 0, ok = 0;
    for (let e = 0; e < X.length; e++) {
      const p = Math.min(1 - 1e-12, Math.max(1e-12, this.predict(X[e])));
      s += -(y[e] * Math.log(p) + (1 - y[e]) * Math.log(1 - p));
      if ((p > 0.5 ? 1 : 0) === y[e]) ok++;
    }
    return { loss: s / X.length, acc: ok / X.length };
  }

  get nParams() { return this.W.reduce((s, w) => s + w.length, 0) + this.b.reduce((s, b) => s + b.length, 0); }
}
