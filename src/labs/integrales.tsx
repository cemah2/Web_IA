import { useMemo, useState } from 'react';
import { Controls, Legend, Readout, Seg, Select, Slider, Stage, fr, useCanvas, usePalette } from './ui';
import { useChallenge } from './challenge';
import { Plot } from './plot';

type Fn = { label: string; f: (x: number) => number; a: number; b: number; y: [number, number] };
const FNS: Record<string, Fn> = {
  carre: { label: 'x² sur [0 ; 2]', f: (x) => x * x, a: 0, b: 2, y: [-0.3, 4.4] },
  cubique: { label: 'x³ − 2x sur [−1,5 ; 2]', f: (x) => x ** 3 - 2 * x, a: -1.5, b: 2, y: [-1.8, 4.4] },
  gauss: { label: 'e^(−x²) sur [−2 ; 2]', f: (x) => Math.exp(-x * x), a: -2, b: 2, y: [-0.1, 1.15] },
  inverse: { label: '1/x sur [1 ; 4]', f: (x) => 1 / x, a: 1, b: 4, y: [-0.1, 1.1] },
  racine: { label: '√x sur [0 ; 4]', f: (x) => Math.sqrt(Math.max(0, x)), a: 0, b: 4, y: [-0.2, 2.2] },
  sinus: { label: 'sin x + 1 sur [0 ; 2π]', f: (x) => Math.sin(x) + 1, a: 0, b: 2 * Math.PI, y: [-0.2, 2.2] },
};
type Meth = 'gauche' | 'droite' | 'milieu' | 'trapezes' | 'simpson';
const METHS: [Meth, string][] = [['gauche', 'rectangles à gauche'], ['droite', 'rectangles à droite'], ['milieu', 'point milieu'], ['trapezes', 'trapèzes'], ['simpson', 'Simpson']];

function quad(f: (x: number) => number, a: number, b: number, n: number, m: Meth): number {
  const h = (b - a) / n;
  let s = 0;
  if (m === 'simpson') {
    const N = n % 2 ? n + 1 : n, hh = (b - a) / N;
    for (let i = 0; i <= N; i++) s += f(a + i * hh) * (i === 0 || i === N ? 1 : i % 2 ? 4 : 2);
    return (s * hh) / 3;
  }
  for (let i = 0; i < n; i++) {
    const x0 = a + i * h, x1 = x0 + h;
    s += m === 'gauche' ? f(x0) : m === 'droite' ? f(x1) : m === 'milieu' ? f((x0 + x1) / 2) : (f(x0) + f(x1)) / 2;
  }
  return s * h;
}

function Riemann() {
  const pal = usePalette();
  const [k, setK] = useState('carre');
  const [m, setM] = useState<Meth>('milieu');
  const [n, setN] = useState(6);
  const F = FNS[k];
  const exact = useMemo(() => quad(F.f, F.a, F.b, 20000, 'simpson'), [k]);
  const approx = quad(F.f, F.a, F.b, n, m);
  useChallenge('simpson', k === 'gauss' && m === 'simpson' && n <= 40 && Math.abs(approx - exact) < 1e-6);
  const errs = useMemo(() => {
    const ns = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128, 200];
    return METHS.map(([mm]) => ns.map((q) => [q, Math.abs(quad(F.f, F.a, F.b, q, mm) - exact)] as [number, number]));
  }, [k, exact]);
  const cols: Record<Meth, string> = { gauche: pal.violet, droite: pal.magenta, milieu: pal.blue, trapezes: pal.aqua, simpson: pal.orange };
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const wide = W > 680, w1 = wide ? W * 0.58 : W, h1 = wide ? H : H * 0.56;
    const pad = (F.b - F.a) * 0.05;
    const pl = new Plot(ctx, w1, h1, pal, [F.a - pad, F.b + pad], F.y, [40, 10, 12, 28]);
    pl.axes({ xlabel: 'x' });
    pl.hline(0, pal.ink3, 1);
    const h = (F.b - F.a) / n, c = pl.ctx;
    const shape = (pts: [number, number][], val: number) => {
      c.fillStyle = val >= 0 ? cols[m] : pal.bad; c.globalAlpha = 0.28; c.beginPath();
      pts.forEach(([x, y], i) => (i ? c.lineTo(pl.X(x), pl.Y(y)) : c.moveTo(pl.X(x), pl.Y(y)))); c.closePath(); c.fill();
      c.globalAlpha = 0.9; c.strokeStyle = val >= 0 ? cols[m] : pal.bad; c.lineWidth = 1.2; c.stroke(); c.globalAlpha = 1;
    };
    if (m === 'simpson') {
      const N = n % 2 ? n + 1 : n, hh = (F.b - F.a) / N;
      for (let i = 0; i < N; i += 2) {
        const x0 = F.a + i * hh, x1 = x0 + hh, x2 = x1 + hh, y0 = F.f(x0), y1 = F.f(x1), y2 = F.f(x2);
        const P = (x: number) => { const l0 = ((x - x1) * (x - x2)) / ((x0 - x1) * (x0 - x2)), l1 = ((x - x0) * (x - x2)) / ((x1 - x0) * (x1 - x2)), l2 = ((x - x0) * (x - x1)) / ((x2 - x0) * (x2 - x1)); return y0 * l0 + y1 * l1 + y2 * l2; };
        const pts: [number, number][] = [[x0, 0]]; for (let t = 0; t <= 24; t++) { const x = x0 + ((x2 - x0) * t) / 24; pts.push([x, P(x)]); } pts.push([x2, 0]);
        shape(pts, (y0 + 4 * y1 + y2) / 6);
      }
    } else for (let i = 0; i < n; i++) {
      const x0 = F.a + i * h, x1 = x0 + h;
      if (m === 'trapezes') shape([[x0, 0], [x0, F.f(x0)], [x1, F.f(x1)], [x1, 0]], F.f(x0) + F.f(x1));
      else { const y = m === 'gauche' ? F.f(x0) : m === 'droite' ? F.f(x1) : F.f((x0 + x1) / 2); shape([[x0, 0], [x0, y], [x1, y], [x1, 0]], y); }
    }
    pl.fn(F.f, pal.ink, 2.5, [], 600, [F.a, F.b]);
    ctx.save(); if (wide) ctx.translate(w1, 0); else ctx.translate(0, h1);
    const p2 = new Plot(ctx, wide ? W - w1 : W, wide ? H : H - h1, pal, [0, Math.log10(200)], [-12, 1], [44, 12, 12, 30]);
    p2.axes({ xlabel: 'log₁₀ n', ylabel: 'log₁₀ |erreur|', yt: [-12, -9, -6, -3, 0] });
    METHS.forEach(([mm], j) => {
      const e = errs[j].filter(([, v]) => v > 1e-15);
      p2.line(e.map(([q]) => Math.log10(q)), e.map(([, v]) => Math.log10(v)), cols[mm], mm === m ? 3 : 1.4);
    });
    const cur = Math.abs(approx - exact);
    if (cur > 1e-15) p2.dot(Math.log10(n), Math.log10(cur), cols[m], 6, '#fff');
    ctx.restore();
  }, [pal, k, m, n, errs]);
  return (
    <div className="lab-grid">
      <Stage height={450}><canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Aire sous une courbe approchée par des rectangles, et erreur selon n" /></Stage>
      <Controls>
        <Select label="Fonction" value={k} onChange={setK} options={Object.entries(FNS).map(([v, f]) => [v, f.label] as [string, string])} />
        <Seg label="Méthode" value={m} onChange={setM} options={METHS.map(([v, l]) => [v, l] as [Meth, string])} />
        <Slider label="Nombre de morceaux n" value={n} min={1} max={64} step={1} onChange={(v) => setN(Math.round(v))} format={(v) => String(v)} />
        <Legend items={METHS.map(([v, l]) => [cols[v], l] as [string, string])} />
        <Readout>
          approximation : <b>{fr(approx, 6)}</b><br />
          intégrale : {fr(exact, 6)}<br />
          erreur : {fr(Math.abs(approx - exact), 6)}<br />
          Diviser h par 2 divise l'erreur par 2 (rectangles), par 4 (milieu, trapèzes), par 16 (Simpson) : les pentes −1, −2 et −4 à droite.
          {k === 'cubique' && <><br />Sous l'axe, l'aire compte négativement (en rouge).</>}
        </Readout>
      </Controls>
    </div>
  );
}

type Dens = 'normale' | 'exponentielle' | 'uniforme' | 'melange';
function pdfOf(d: Dens, p: number, q: number) {
  const g = (x: number, m: number, s: number) => Math.exp(-((x - m) ** 2) / (2 * s * s)) / (s * Math.sqrt(2 * Math.PI));
  if (d === 'normale') return (x: number) => g(x, p, q);
  if (d === 'exponentielle') return (x: number) => (x < 0 ? 0 : p * Math.exp(-p * x));
  if (d === 'uniforme') return (x: number) => (x >= p && x <= p + q ? 1 / q : 0);
  return (x: number) => 0.6 * g(x, -1.2, 0.6) + 0.4 * g(x, 1.5, 0.9 * q);
}

function Density() {
  const pal = usePalette();
  const [d, setD] = useState<Dens>('normale');
  const [p, setP] = useState(0), [q, setQ] = useState(1);
  const [a, setA] = useState(-1), [b, setB] = useState(1);
  const [qq, setQq] = useState(0.9);
  const lo = -5, hi = 5, N = 2000;
  const { xs, pdf, cdf } = useMemo(() => {
    const f = pdfOf(d, p, q);
    const xs = Array.from({ length: N + 1 }, (_, i) => lo + ((hi - lo) * i) / N);
    const pdf = xs.map(f), cdf = [0];
    for (let i = 1; i <= N; i++) cdf.push(cdf[i - 1] + ((pdf[i - 1] + pdf[i]) / 2) * ((hi - lo) / N));
    const tot = cdf[N] || 1;
    return { xs, pdf, cdf: cdf.map((v) => v / tot) };
  }, [d, p, q]);
  const F = (x: number) => { const i = Math.max(0, Math.min(N, Math.round(((x - lo) / (hi - lo)) * N))); return cdf[i]; };
  const quant = (t: number) => { let i = 0; while (i < N && cdf[i] < t) i++; return xs[i]; };
  const xq = quant(qq);
  const lo2 = Math.min(a, b), hi2 = Math.max(a, b);
  const prob = F(hi2) - F(lo2);
  const pmax = Math.max(...pdf);
  useChallenge('densite', pmax > 1);
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const h1 = H * 0.56;
    const pl = new Plot(ctx, W, h1, pal, [lo, hi], [0, Math.max(0.5, pmax * 1.12)], [44, 12, 12, 26]);
    pl.axes({ ylabel: 'densité f(x)' });
    const f = pdfOf(d, p, q);
    pl.area(f, lo2, hi2, pal.blue, 0.35);
    pl.line(xs, pdf, pal.blue, 2.5);
    pl.vline(xq, pal.orange, 1.5, [5, 3]);
    pl.text(`P(${fr(lo2, 2)} ≤ X ≤ ${fr(hi2, 2)}) = ${fr(prob, 3)}`, (lo2 + hi2) / 2, Math.max(0.5, pmax * 1.12) * 0.92, pal.blue, 'center', 'middle', 12.5, true);
    ctx.save(); ctx.translate(0, h1);
    const p2 = new Plot(ctx, W, H - h1, pal, [lo, hi], [0, 1.05], [44, 12, 10, 30]);
    p2.axes({ xlabel: 'x', ylabel: 'répartition F(x)', yt: [0, 0.5, 1] });
    p2.line(xs, cdf, pal.ink, 2.5);
    for (const x of [lo2, hi2]) { p2.vline(x, pal.blue, 1, [3, 3]); p2.dot(x, F(x), pal.blue, 5, '#fff'); }
    p2.ctx.strokeStyle = pal.blue; p2.ctx.lineWidth = 4; p2.ctx.beginPath(); p2.ctx.moveTo(p2.X(hi2) + 8, p2.Y(F(lo2))); p2.ctx.lineTo(p2.X(hi2) + 8, p2.Y(F(hi2))); p2.ctx.stroke();
    p2.hline(qq, pal.orange, 1, [5, 3]); p2.vline(xq, pal.orange, 1.5, [5, 3]); p2.dot(xq, qq, pal.orange, 5, '#fff');
    ctx.restore();
  }, [pal, xs, pdf, cdf, a, b, qq, d, p, q]);
  const changeD = (v: Dens) => { setD(v); if (v === 'normale') { setP(0); setQ(1); } else if (v === 'exponentielle') { setP(1); setQ(1); } else if (v === 'uniforme') { setP(-1); setQ(2); } else { setP(0); setQ(1); } };
  return (
    <div className="lab-grid">
      <Stage height={470}><canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Densité, aire entre a et b, et fonction de répartition" /></Stage>
      <Controls>
        <Seg label="Loi" value={d} onChange={changeD} options={[['normale', 'normale'], ['exponentielle', 'exponentielle'], ['uniforme', 'uniforme'], ['melange', 'mélange']]} />
        {d === 'normale' && <><Slider label="μ" value={p} min={-2} max={2} step={0.05} onChange={setP} /><Slider label="σ" value={q} min={0.15} max={2} step={0.01} onChange={setQ} /></>}
        {d === 'exponentielle' && <Slider label="λ" value={p} min={0.2} max={4} step={0.05} onChange={setP} />}
        {d === 'uniforme' && <><Slider label="début" value={p} min={-4} max={2} step={0.05} onChange={setP} /><Slider label="largeur" value={q} min={0.2} max={4} step={0.05} onChange={setQ} /></>}
        {d === 'melange' && <Slider label="étalement de la 2e bosse" value={q} min={0.3} max={2} step={0.01} onChange={setQ} />}
        <Slider label="a" value={a} min={-5} max={5} step={0.05} onChange={setA} />
        <Slider label="b" value={b} min={-5} max={5} step={0.05} onChange={setB} />
        <Slider label="quantile d'ordre" value={qq} min={0.01} max={0.99} step={0.01} onChange={setQq} />
        <Legend items={[[pal.blue, 'P(a ≤ X ≤ b) : une aire, et un saut de F'], [pal.orange, 'quantile', 'dash']]} />
        <Readout>
          P(a ≤ X ≤ b) = F(b) − F(a) = {fr(F(hi2), 3)} − {fr(F(lo2), 3)} = <b>{fr(prob, 3)}</b><br />
          quantile d'ordre {fr(qq, 2)} : x = <b>{fr(xq, 3)}</b>, la valeur sous laquelle tombent {fr(100 * qq, 0)} % des tirages.<br />
          densité maximale : {fr(pmax, 2)}{pmax > 1 ? ' : une densité peut dépasser 1, seule son aire totale vaut 1.' : ''}
        </Readout>
      </Controls>
    </div>
  );
}

/** Integrals and densities: Riemann sums and their errors, probability as an area, the distribution function and quantiles. */
export default function Integrales() {
  const [tab, setTab] = useState<'r' | 'd'>('r');
  return (
    <div style={{ display: 'grid', gap: '.8rem' }}>
      <Seg value={tab} onChange={setTab} options={[['r', 'Aire sous une courbe'], ['d', 'Densité et fonction de répartition']]} />
      {tab === 'r' ? <Riemann /> : <Density />}
    </div>
  );
}
