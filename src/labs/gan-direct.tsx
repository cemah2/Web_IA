import { useEffect, useMemo, useRef, useState } from 'react';
import { Gan, frechet, gaussian, modeCenters, modesCovered, mulberry, sampleData, batchStd, type DataKind, type GLoss } from './gan-net';
import { Btn, Check, Controls, Legend, Readout, Seg, Select, Slider, Stage, fr, useCanvas, usePalette } from './ui';
import { Plot, mixHex } from './plot';
import { useChallenge } from './challenge';

const EXT = 3.1;
const N = 500;
const LN2 = Math.log(2);

type Settings = { data: DataKind; loss: GLoss; lrD: number; lrG: number; kD: number; mbstd: boolean };
const BASE: Settings = { data: 'anneau', loss: 'nonsat', lrD: 1e-3, lrG: 1e-3, kD: 1, mbstd: false };
const PRESETS: [string, string, Partial<Settings>][] = [
  ['base', 'Réglage de base', {}],
  ['rapide', 'G trop rapide', { lrG: 5e-3 }],
  ['sature', 'D trop fort, loss minimax', { loss: 'minimax', kD: 5, lrD: 3e-3 }],
  ['mb', 'Écart-type du mini-batch', { mbstd: true }],
];
const same = (a: Settings, b: Settings) => a.loss === b.loss && a.kD === b.kD && Math.abs(Math.log10(a.lrD / b.lrD)) < 0.01 && Math.abs(Math.log10(a.lrG / b.lrG)) < 0.01 && a.mbstd === b.mbstd;

type Hist = { it: number; lossD: number; lossG: number; fre: number }[];
type View = {
  it: number; lossD: number; lossG: number; dReal: number; dFake: number; fre: number; push: number;
  modes: ReturnType<typeof modesCovered>; fakes: Float64Array; arrows: Float64Array; logitGrad: number;
};

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const lrFmt = (v: number) => {
  const e = Math.floor(Math.log10(v) + 1e-9), m = v / 10 ** e;
  const pow = `10⁻${SUP[-e]}`;
  return Math.abs(m - 1) < 0.05 ? pow : `${fr(m, 1).replace(/,0$/, '')} × ${pow}`;
};

/** A GAN on 2-D points, trained live in the browser: the generator's cloud, the discriminator's verdict, and the push of the gradient. */
export default function GanDirect() {
  const pal = usePalette();
  const [s, setS] = useState<Settings>(BASE);
  const [seed, setSeed] = useState(1);
  const [running, setRunning] = useState(false);
  const [arrows, setArrows] = useState(true);
  const [hopSeen, setHopSeen] = useState(false);
  const gan = useRef<Gan | null>(null);
  const hist = useRef<Hist>([]);
  const ema = useRef({ lossD: 2 * LN2, lossG: LN2, dReal: 0.5, dFake: 0.5 });
  const dom = useRef(-1);
  const frame = useRef(0);
  const heat = useRef<{ data: Float32Array; xr: number; yr: number; nx: number; ny: number } | null>(null);
  const heatDirty = useRef(true);
  const [view, setView] = useState<View | null>(null);

  // the points shown: fixed noise for the generator (so the cloud can be followed) and a fixed real sample
  const z = useMemo(() => { const g = gaussian(mulberry(99)); return Float64Array.from({ length: 2 * N }, () => g()); }, []);
  const real = useMemo(() => sampleData(s.data, N, mulberry(7), gaussian(mulberry(8))), [s.data]);
  const realStd = useMemo(() => batchStd(real, N).s, [real]);

  const snapshot = (withHeat: boolean): View => {
    const g = gan.current!;
    const fakes = g.generate(z, N);
    const fakeStd = batchStd(fakes, N).s;
    const v = g.verdict(fakes, N, fakeStd);
    let push = 0, logitGrad = 0;
    for (let r = 0; r < N; r++) {
      push += Math.hypot(v.push[2 * r], v.push[2 * r + 1]) / N;
      logitGrad += (g.cfg.loss === 'nonsat' ? 1 - v.p[r] : v.p[r]) / N; // |∂L_G/∂a| for one fake
    }
    if (withHeat) heatDirty.current = true;
    return {
      it: g.it, lossD: ema.current.lossD, lossG: ema.current.lossG, dReal: ema.current.dReal, dFake: ema.current.dFake,
      fre: frechet(real, N, fakes, N), push, logitGrad, modes: modesCovered(s.data, fakes, N), fakes, arrows: v.push,
    };
  };

  const build = (st: Settings, sd: number) => {
    gan.current = new Gan({ ...st, batch: 64, seed: sd });
    hist.current = [];
    ema.current = { lossD: 2 * LN2, lossG: st.loss === 'nonsat' ? LN2 : -LN2, dReal: 0.5, dFake: 0.5 };
    dom.current = -1;
    setView(snapshot(true));
  };
  useEffect(() => { build(s, seed); }, [seed, s.mbstd]); // a new D input (the batch spread) needs new networks
  useEffect(() => { // live changes: the networks keep training with the new settings
    if (!gan.current) return;
    Object.assign(gan.current.cfg, { data: s.data, loss: s.loss, lrD: s.lrD, lrG: s.lrG, kD: s.kD });
    dom.current = -1;
    if (!running) setView(snapshot(true));
  }, [s.data, s.loss, s.lrD, s.lrG, s.kD]);

  const train = (maxMs: number, maxIt: number) => {
    const g = gan.current!;
    const t0 = performance.now();
    let n = 0;
    while (n < maxIt && performance.now() - t0 < maxMs) {
      const st = g.step();
      const e = ema.current, a = 0.03;
      e.lossD += a * (st.lossD - e.lossD); e.lossG += a * (st.lossG - e.lossG); e.dReal += a * (st.dReal - e.dReal); e.dFake += a * (st.dFake - e.dFake);
      n++;
      if (g.it % 10 === 0) {
        hist.current.push({ it: g.it, lossD: e.lossD, lossG: e.lossG, fre: NaN });
        if (hist.current.length > 900) hist.current = hist.current.filter((_, i) => i % 2 === 0);
      }
    }
    if (!Number.isFinite(ema.current.lossD) || !Number.isFinite(ema.current.lossG)) setRunning(false);
  };

  const refresh = () => {
    const v = snapshot(frame.current % 4 === 0);
    const h = hist.current;
    if (h.length) h[h.length - 1].fre = v.fre;
    // the group that holds the most fakes is abandoned for another one: the generator jumps
    if (v.modes && v.it > 150) {
      const c = v.modes.counts, d = c.indexOf(Math.max(...c));
      if (dom.current >= 0 && d !== dom.current && c[dom.current] < 0.02 * N && c[d] > 0.05 * N) setHopSeen(true);
      dom.current = d;
    }
    setView(v);
  };

  useEffect(() => {
    if (!running) return;
    let raf = 0, alive = true;
    const loop = () => {
      if (!alive || !gan.current) return;
      train(11, 60);
      frame.current++;
      refresh();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, [running]);

  const steps = (n: number) => { if (!gan.current) return; for (let k = 0; k < n; k += 20) train(1e9, Math.min(20, n - k)); frame.current = 0; refresh(); };

  // ---------- drawing ----------
  const main = useCanvas((ctx, W, H) => {
    if (!view || !pal.stage) return;
    const asp = W / H;
    const xr = asp >= 1 ? EXT * asp : EXT, yr = asp >= 1 ? EXT : EXT / asp;
    const p = new Plot(ctx, W, H, pal, [-xr, xr], [-yr, yr], [0, 0, 0, 0]);
    p.clear();
    const g = gan.current;
    if (g && (heatDirty.current || !heat.current || heat.current.xr !== xr || heat.current.yr !== yr)) {
      const ny = 56, nx = Math.round(ny * (xr / yr)), P = new Float64Array(2 * nx * ny);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        P[2 * k] = -xr + (2 * xr * (i + 0.5)) / nx; P[2 * k + 1] = yr - (2 * yr * (j + 0.5)) / ny;
      }
      heat.current = { data: Float32Array.from(g.verdict(P, nx * ny, realStd).p), xr, yr, nx, ny };
      heatDirty.current = false;
    }
    if (heat.current) {
      const { nx, ny, data } = heat.current, img = ctx.createImageData(nx, ny);
      const toHex = (c: string) => (c.startsWith('#') ? c : '#888888');
      const bg = toHex(pal.stage), blue = toHex(pal.blue), orange = toHex(pal.orange);
      for (let k = 0; k < nx * ny; k++) {
        const d = data[k];
        const c = mixHex(bg, d >= 0.5 ? blue : orange, Math.min(1, Math.abs(2 * d - 1)) * (pal.dark ? 0.5 : 0.38));
        img.data[4 * k] = c[0]; img.data[4 * k + 1] = c[1]; img.data[4 * k + 2] = c[2]; img.data[4 * k + 3] = 255;
      }
      const tmp = document.createElement('canvas'); tmp.width = nx; tmp.height = ny;
      tmp.getContext('2d')!.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(tmp, 0, 0, W, H);
    }
    for (const [cx, cy] of modeCenters(s.data)) { ctx.beginPath(); ctx.arc(p.X(cx), p.Y(cy), Math.abs(p.X(0.3) - p.X(0)), 0, 2 * Math.PI); ctx.strokeStyle = pal.ink3; ctx.setLineDash([3, 3]); ctx.stroke(); ctx.setLineDash([]); }
    ctx.globalAlpha = 0.55;
    for (let r = 0; r < N; r++) p.dot(real[2 * r], real[2 * r + 1], pal.blue, 1.8);
    ctx.globalAlpha = 0.9;
    for (let r = 0; r < N; r++) p.dot(view.fakes[2 * r], view.fakes[2 * r + 1], pal.orange, 2.1);
    ctx.globalAlpha = 1;
    if (arrows) {
      ctx.strokeStyle = pal.ink; ctx.fillStyle = pal.ink; ctx.lineWidth = 1.3;
      for (let r = 0; r < N; r += 8) {
        const x = view.fakes[2 * r], y = view.fakes[2 * r + 1];
        if (Math.abs(x) > xr || Math.abs(y) > yr) continue;
        const gx = view.arrows[2 * r], gy = view.arrows[2 * r + 1], m = Math.hypot(gx, gy);
        const len = Math.min(36, 16 * m);
        if (len < 1.5) continue;
        const ux = gx / m, uy = -gy / m;
        const x0 = p.X(x), y0 = p.Y(y), x1 = x0 + ux * len, y1 = y0 + uy * len;
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 - 5 * ux + 3 * uy, y1 - 5 * uy - 3 * ux); ctx.lineTo(x1 - 5 * ux - 3 * uy, y1 - 5 * uy + 3 * ux); ctx.closePath(); ctx.fill();
      }
    }
  }, [view, pal, arrows, real]);

  const chart = useCanvas((ctx, W, H) => {
    if (!pal.stage) return;
    ctx.fillStyle = pal.paper; ctx.fillRect(0, 0, W, H);
    const h = hist.current;
    const stack = W < 560; // narrow screens: one chart above the other
    const cw = stack ? W : W / 2 - 6, ch = stack ? H / 2 : H;
    const itMax = Math.max(100, h.length ? h[h.length - 1].it : 100);
    const clip = (pl: Plot, draw: () => void) => { ctx.save(); ctx.beginPath(); ctx.rect(pl.l, pl.t, cw - pl.l - pl.r, ch - pl.t - pl.b); ctx.clip(); draw(); ctx.restore(); };
    // losses, with their value at the equilibrium
    const lo = Math.min(-1, ...h.map((e) => e.lossG)), hi = Math.max(2, ...h.map((e) => Math.max(e.lossD, e.lossG)));
    const a = new Plot(ctx, cw, ch, pal, [0, itMax], [Math.max(-4, lo), Math.min(6, hi)], [38, 8, stack ? 44 : 30, 22]);
    a.axes({});
    clip(a, () => {
      a.hline(2 * LN2, pal.violet, 1, [4, 4]); a.hline(s.loss === 'nonsat' ? LN2 : -LN2, pal.orange, 1, [4, 4]);
      a.line(h.map((e) => e.it), h.map((e) => e.lossD), pal.violet, 2);
      a.line(h.map((e) => e.it), h.map((e) => e.lossG), pal.orange, 2);
    });
    ctx.save();
    if (stack) ctx.translate(0, ch); else ctx.translate(W / 2 + 6, 0);
    const fv = h.filter((e) => Number.isFinite(e.fre));
    const sorted = fv.map((e) => e.fre).sort((x, y) => x - y);
    const q90 = sorted.length ? sorted[Math.floor(0.9 * (sorted.length - 1))] : 0.2;
    const b = new Plot(ctx, cw, ch, pal, [0, itMax], [0, Math.min(3, Math.max(0.1, 1.6 * q90))], [38, 8, stack ? 10 : 30, 22]);
    b.axes({ xlabel: 'itération' });
    clip(b, () => b.line(fv.map((e) => e.it), fv.map((e) => e.fre), pal.aqua, 2));
    ctx.restore();
  }, [view, pal, s.loss]);

  // ---------- challenges ----------
  useChallenge('huit', s.data === 'anneau' && !!view?.modes && view.modes.covered === 8 && view.modes.quality >= 0.6);
  useChallenge('saut', s.data === 'anneau' && hopSeen);
  useChallenge('sature', s.loss === 'minimax' && !!view && view.it > 200 && view.dFake < 0.15);
  useChallenge('frechet', s.data === 'gaussienne' && !!view && view.it > 300 && view.fre < 0.03);

  const set = (p: Partial<Settings>) => setS((o) => ({ ...o, ...p }));
  const preset = (p: Partial<Settings>) => { const n = { ...BASE, data: s.data, ...p }; setS(n); setHopSeen(false); if (n.mbstd === s.mbstd) build(n, seed); };
  const mode = view?.modes;

  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.8rem' }}>
        <Stage height={470} overlay={<>itération {view?.it ?? 0}{mode ? <> · {mode.covered} groupe{mode.covered > 1 ? 's' : ''} sur {mode.total} couvert{mode.covered > 1 ? 's' : ''}</> : null}</>}
          hint="fond : verdict de D, bleu « vrai », orange « faux » · flèches : où le gradient pousse les faux">
          <canvas ref={main} style={{ width: '100%', height: '100%', display: 'block' }}
            aria-label="Les vraies données en bleu, les faux du générateur en orange, le verdict du discriminateur en fond, et des flèches qui montrent où le gradient pousse les faux" />
        </Stage>
        <div className="lab-stage gan-chart" style={{ minHeight: 0, background: 'var(--paper)' }}>
          <canvas ref={chart} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Courbes des losses de D et de G, et de la distance de Fréchet entre vrais et faux" />
          <div className="stage-overlay"><Legend items={[[pal.violet, 'loss de D'], [pal.orange, 'loss de G'], [pal.aqua, 'distance de Fréchet']]} /></div>
        </div>
        <style>{`.gan-chart{height:150px}@media (max-width:600px){.gan-chart{height:280px}}`}</style>
      </div>
      <Controls>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn primary onClick={() => setRunning((r) => !r)}>{running ? 'Pause' : 'Entraîner'}</Btn>
          <Btn onClick={() => steps(100)} disabled={running}>+100 itérations</Btn>
          <Btn onClick={() => { setRunning(false); setHopSeen(false); build(s, seed); }}>Réinitialiser</Btn>
          <Btn onClick={() => { setRunning(false); setHopSeen(false); setSeed((x) => x + 1); }}>Autres poids</Btn>
        </div>
        <Readout>
          L_D : <b>{fr(view?.lossD ?? 0, 3)}</b> <span className="muted">(2 ln 2 ≈ 1,386 à l'équilibre)</span><br />
          L_G : <b>{fr(view?.lossG ?? 0, 3)}</b> <span className="muted">({s.loss === 'nonsat' ? 'ln 2 ≈ 0,693' : '−ln 2 ≈ −0,693'})</span><br />
          D moyen : <b>{fr(view?.dReal ?? 0.5, 2)}</b> sur les vrais, <b>{fr(view?.dFake ?? 0.5, 2)}</b> sur les faux<br />
          gradient au logit des faux : <b>{fr(view?.logitGrad ?? 0, 2)}</b> <span className="muted">({s.loss === 'nonsat' ? '1 − D' : 'D'} en moyenne)</span><br />
          longueur moyenne des flèches : <b>{fr(view?.push ?? 0, 2)}</b><br />
          distance de Fréchet : <b>{fr(view?.fre ?? 0, 3)}</b>
          {mode && <><br />groupes couverts : <b>{mode.covered} sur {mode.total}</b>, {Math.round(mode.quality * 100)} % des faux sur un groupe</>}
        </Readout>
        <h3>Scénarios</h3>
        <div className="seg">{PRESETS.map(([k, l, p]) => (
          <button key={k} aria-pressed={same(s, { ...BASE, data: s.data, ...p })} onClick={() => preset(p)}>{l}</button>
        ))}</div>
        <Select label="Données" value={s.data} options={[['anneau', 'Anneau de 8 groupes'], ['grille', 'Grille de 9 groupes'], ['lunes', 'Deux lunes'], ['gaussienne', 'Une gaussienne']]} onChange={(v) => { set({ data: v }); setHopSeen(false); }} />
        <Seg label="Loss du générateur" value={s.loss} options={[['nonsat', 'non saturante'], ['minimax', 'minimax']]} onChange={(v) => set({ loss: v })} />
        <p className="small muted" style={{ margin: '-.2rem 0 0' }}>{s.loss === 'nonsat' ? 'G minimise −ln D(G(z)).' : 'G minimise ln(1 − D(G(z))), le jeu d\'origine.'}</p>
        <Slider label="Learning rate de D" value={Math.log10(s.lrD)} min={-4} max={-2} step={0.05} onChange={(v) => set({ lrD: 10 ** v })} format={() => lrFmt(s.lrD)} />
        <Slider label="Learning rate de G" value={Math.log10(s.lrG)} min={-4} max={-2} step={0.05} onChange={(v) => set({ lrG: 10 ** v })} format={() => lrFmt(s.lrG)} />
        <Slider label="Pas de D par pas de G" value={s.kD} min={1} max={5} step={1} onChange={(v) => set({ kD: Math.round(v) })} format={(v) => String(v)} />
        <Check label="D voit l'écart-type du mini-batch (repart de zéro)" checked={s.mbstd} onChange={(v) => { setRunning(false); set({ mbstd: v }); setHopSeen(false); }} />
        <Check label="Flèches du gradient sur les faux" checked={arrows} onChange={setArrows} />
        <Legend items={[[pal.blue, 'vraies données'], [pal.orange, 'faux G(z)']]} />
        <p className="small muted" style={{ margin: 0 }}>Deux réseaux de deux couches cachées de 32 neurones (Leaky ReLU), Adam avec β₁ = 0,5, mini-batchs de 64. Le bruit z est une gaussienne de dimension 2 ; les 500 faux affichés viennent toujours des mêmes z.</p>
      </Controls>
    </div>
  );
}
