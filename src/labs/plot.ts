// Minimal 2D plotting on a canvas, in the style of the workbooks' figures (light grid, French number format).
import type { Palette } from './ui';

export const frn = (x: number, d = 1) => {
  const s = (Math.round(x * 10 ** d) / 10 ** d).toFixed(d).replace('.', ',');
  return s.startsWith('-') ? '−' + s.slice(1) : s;
};

export function niceTicks(a: number, b: number, n = 5) {
  const span = b - a;
  const step0 = span / n;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n + 1) ?? mag * 10;
  const out: number[] = [];
  for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push(Math.abs(v) < 1e-12 ? 0 : v);
  return out;
}

export class Plot {
  ctx: CanvasRenderingContext2D;
  W: number; H: number;
  l: number; r: number; t: number; b: number;
  x0: number; x1: number; y0: number; y1: number;
  pal: Palette;
  constructor(ctx: CanvasRenderingContext2D, W: number, H: number, pal: Palette, x: [number, number], y: [number, number], pad: [number, number, number, number] = [42, 16, 14, 34]) {
    this.ctx = ctx; this.W = W; this.H = H; this.pal = pal;
    [this.l, this.r, this.t, this.b] = pad;
    [this.x0, this.x1] = x; [this.y0, this.y1] = y;
  }
  X = (x: number) => this.l + ((x - this.x0) / (this.x1 - this.x0)) * (this.W - this.l - this.r);
  Y = (y: number) => this.H - this.b - ((y - this.y0) / (this.y1 - this.y0)) * (this.H - this.t - this.b);
  invX = (px: number) => this.x0 + ((px - this.l) / (this.W - this.l - this.r)) * (this.x1 - this.x0);
  invY = (py: number) => this.y0 + ((this.H - this.b - py) / (this.H - this.t - this.b)) * (this.y1 - this.y0);
  clear(bg?: string) { this.ctx.fillStyle = bg ?? this.pal.stage; this.ctx.fillRect(0, 0, this.W, this.H); }
  axes(opts: { xlabel?: string; ylabel?: string; xt?: number[]; yt?: number[]; grid?: boolean; dx?: number; dy?: number } = {}) {
    const { ctx, pal } = this;
    const xt = opts.xt ?? niceTicks(this.x0, this.x1, 6), yt = opts.yt ?? niceTicks(this.y0, this.y1, 5);
    ctx.font = '11.5px "Atkinson Hyperlegible Next", system-ui, sans-serif';
    ctx.lineWidth = 1;
    if (opts.grid !== false) {
      ctx.strokeStyle = pal.rule;
      for (const v of xt) { ctx.beginPath(); ctx.moveTo(this.X(v), this.t); ctx.lineTo(this.X(v), this.H - this.b); ctx.stroke(); }
      for (const v of yt) { ctx.beginPath(); ctx.moveTo(this.l, this.Y(v)); ctx.lineTo(this.W - this.r, this.Y(v)); ctx.stroke(); }
    }
    ctx.strokeStyle = pal.ink3;
    ctx.beginPath(); ctx.moveTo(this.l, this.H - this.b); ctx.lineTo(this.W - this.r, this.H - this.b); ctx.moveTo(this.l, this.t); ctx.lineTo(this.l, this.H - this.b); ctx.stroke();
    ctx.fillStyle = pal.ink2; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    for (const v of xt) ctx.fillText(frn(v, opts.dx ?? (Math.abs(v) < 10 && v % 1 ? 1 : 0)), this.X(v), this.H - this.b + 4);
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (const v of yt) ctx.fillText(frn(v, opts.dy ?? (Math.abs(v) < 10 && v % 1 ? (Math.abs(v * 10) % 1 ? 2 : 1) : 0)), this.l - 5, this.Y(v));
    if (opts.xlabel) { ctx.textAlign = 'right'; ctx.textBaseline = 'bottom'; ctx.fillText(opts.xlabel, this.W - this.r, this.H - this.b - 4); }
    if (opts.ylabel) { ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(opts.ylabel, this.l + 6, this.t + 2); }
  }
  line(xs: ArrayLike<number>, ys: ArrayLike<number>, color: string, width = 2, dash: number[] = []) {
    const { ctx } = this;
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash); ctx.beginPath();
    let pen = false;
    for (let i = 0; i < xs.length; i++) {
      const y = ys[i];
      if (!Number.isFinite(y)) { pen = false; continue; }
      const px = this.X(xs[i]), py = this.Y(y);
      if (!pen) { ctx.moveTo(px, py); pen = true; } else ctx.lineTo(px, py);
    }
    ctx.stroke(); ctx.setLineDash([]);
  }
  fn(f: (x: number) => number, color: string, width = 2, dash: number[] = [], n = 400, range?: [number, number]) {
    const [a, b] = range ?? [this.x0, this.x1];
    const xs = Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
    const span = this.y1 - this.y0;
    const ys = xs.map((x) => { const y = f(x); return y > this.y1 + 10 * span || y < this.y0 - 10 * span ? NaN : y; });
    // break the curve at a pole (1/x): a jump of more than twice the visible height between two samples
    for (let i = 1; i < ys.length; i++) if (Math.abs(ys[i] - ys[i - 1]) > 2 * span && Math.sign(ys[i]) !== Math.sign(ys[i - 1])) ys[i - 1] = NaN;
    this.line(xs, ys, color, width, dash);
  }
  area(f: (x: number) => number, a: number, b: number, color: string, alpha = 0.25, base = 0) {
    const { ctx } = this;
    ctx.fillStyle = color; ctx.globalAlpha = alpha; ctx.beginPath();
    ctx.moveTo(this.X(a), this.Y(base));
    for (let i = 0; i <= 200; i++) { const x = a + ((b - a) * i) / 200; ctx.lineTo(this.X(x), this.Y(f(x))); }
    ctx.lineTo(this.X(b), this.Y(base)); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1;
  }
  dot(x: number, y: number, color: string, r = 4, stroke?: string, hollow = false) {
    const { ctx } = this;
    ctx.beginPath(); ctx.arc(this.X(x), this.Y(y), r, 0, Math.PI * 2);
    if (hollow) { ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke(); return; }
    ctx.fillStyle = color; ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
  }
  text(s: string, x: number, y: number, color?: string, align: CanvasTextAlign = 'left', base: CanvasTextBaseline = 'middle', size = 12, bold = false) {
    const { ctx } = this;
    ctx.font = `${bold ? '700 ' : ''}${size}px "Atkinson Hyperlegible Next", system-ui, sans-serif`;
    ctx.fillStyle = color ?? this.pal.ink; ctx.textAlign = align; ctx.textBaseline = base;
    ctx.fillText(s, this.X(x), this.Y(y));
  }
  vline(x: number, color: string, width = 1.5, dash: number[] = []) {
    this.ctx.strokeStyle = color; this.ctx.lineWidth = width; this.ctx.setLineDash(dash);
    this.ctx.beginPath(); this.ctx.moveTo(this.X(x), this.t); this.ctx.lineTo(this.X(x), this.H - this.b); this.ctx.stroke(); this.ctx.setLineDash([]);
  }
  hline(y: number, color: string, width = 1.5, dash: number[] = []) {
    this.ctx.strokeStyle = color; this.ctx.lineWidth = width; this.ctx.setLineDash(dash);
    this.ctx.beginPath(); this.ctx.moveTo(this.l, this.Y(y)); this.ctx.lineTo(this.W - this.r, this.Y(y)); this.ctx.stroke(); this.ctx.setLineDash([]);
  }
  bars(xs: number[], ys: number[], w: number, color: string, alpha = 0.85) {
    const { ctx } = this;
    ctx.fillStyle = color; ctx.globalAlpha = alpha;
    for (let i = 0; i < xs.length; i++) { const a = this.X(xs[i] - w / 2), b = this.X(xs[i] + w / 2); ctx.fillRect(a + 1, this.Y(ys[i]), b - a - 2, this.Y(0) - this.Y(ys[i])); }
    ctx.globalAlpha = 1;
  }
}

/** Hex colour mix, for heatmaps. */
export function mixHex(a: string, b: string, t: number): [number, number, number] {
  const pa = parseInt(a.replace('#', ''), 16), pb = parseInt(b.replace('#', ''), 16);
  t = Math.max(0, Math.min(1, t));
  return [((pa >> 16) & 255) * (1 - t) + ((pb >> 16) & 255) * t, ((pa >> 8) & 255) * (1 - t) + ((pb >> 8) & 255) * t, (pa & 255) * (1 - t) + (pb & 255) * t];
}

/** Paint a scalar field v(x, y) ∈ [0, 1] over the plot area with a two-colour diverging map. */
export function field(p: Plot, f: (x: number, y: number) => number, lo: string, hi: string, mid: string, res = 80, alpha = 1) {
  const img = p.ctx.createImageData(res, res);
  for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
    const x = p.x0 + ((p.x1 - p.x0) * (i + 0.5)) / res, y = p.y1 - ((p.y1 - p.y0) * (j + 0.5)) / res;
    const v = f(x, y);
    const c = v < 0.5 ? mixHex(lo, mid, v * 2) : mixHex(mid, hi, (v - 0.5) * 2);
    const k = (j * res + i) * 4;
    img.data[k] = c[0]; img.data[k + 1] = c[1]; img.data[k + 2] = c[2]; img.data[k + 3] = 255 * alpha;
  }
  const tmp = document.createElement('canvas'); tmp.width = res; tmp.height = res;
  tmp.getContext('2d')!.putImageData(img, 0, 0);
  p.ctx.imageSmoothingEnabled = true;
  p.ctx.drawImage(tmp, p.l, p.t, p.W - p.l - p.r, p.H - p.t - p.b);
}

export const midTone = (pal: Palette) => (pal.dark ? '#1d2750' : '#f2f5fa');
