import { useState } from 'react';
import { Btn, Controls, Legend, Readout, Seg, Slider, Stage, fr, rng, useCanvas, usePalette } from './ui';
import { Plot } from './plot';

const Z: Record<string, number> = { '0.8': 1.2816, '0.9': 1.6449, '0.95': 1.96, '0.99': 2.5758 };
// Student quantiles t_{0.975} for small n (approximations of the usual table) — used when σ is estimated.
const tq = (df: number, conf: number) => {
  const z = Z[String(conf)];
  // Cornish–Fisher expansion of the Student quantile
  return z + (z ** 3 + z) / (4 * df) + (5 * z ** 5 + 16 * z ** 3 + 3 * z) / (96 * df * df);
};

/** 100 confidence intervals from 100 samples: about 95 % of them contain the true mean, none knows if it does. */
export default function Intervalles() {
  const pal = usePalette();
  const [n, setN] = useState(15);
  const [conf, setConf] = useState<'0.8' | '0.9' | '0.95' | '0.99'>('0.95');
  const [known, setKnown] = useState(false);
  const [seed, setSeed] = useState(1);
  const [total, setTotal] = useState({ k: 0, ok: 0 });
  const mu = 10, sigma = 3;
  const r = rng(seed);
  const ivs = Array.from({ length: 100 }, () => {
    const xs = Array.from({ length: n }, () => mu + sigma * r.n());
    const m = xs.reduce((a, b) => a + b, 0) / n;
    const s = Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1));
    const q = known ? Z[conf] : tq(n - 1, Number(conf));
    const half = q * (known ? sigma : s) / Math.sqrt(n);
    return { m, lo: m - half, hi: m + half, ok: m - half <= mu && mu <= m + half };
  });
  const ok = ivs.filter((i) => i.ok).length;
  const ref = useCanvas((ctx, W, H) => {
    const pl = new Plot(ctx, W, H, pal, [0, 101], [mu - 9, mu + 9], [36, 12, 12, 26]);
    pl.clear(); pl.axes({ xlabel: 'échantillon', ylabel: 'intervalle' });
    pl.hline(mu, pal.ink, 2);
    ivs.forEach((iv, k) => {
      const c = iv.ok ? pal.blue : pal.margin;
      ctx.strokeStyle = c; ctx.lineWidth = iv.ok ? 2 : 3;
      ctx.beginPath(); ctx.moveTo(pl.X(k + 1), pl.Y(iv.lo)); ctx.lineTo(pl.X(k + 1), pl.Y(iv.hi)); ctx.stroke();
      pl.dot(k + 1, iv.m, c, 2.2);
    });
    pl.text('vraie moyenne μ = 10', 1, mu + 0.6, pal.ink, 'left', 'bottom', 12, true);
  }, [pal, seed, n, conf, known]);
  return (
    <div className="lab-grid">
      <Stage height={500} overlay={<>{ok} intervalles sur 100 contiennent μ</>}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Cent intervalles de confiance" />
      </Stage>
      <Controls>
        <Slider label="Taille de chaque échantillon n" value={n} min={3} max={200} step={1} onChange={(v) => setN(Math.round(v))} format={(v) => String(v)} />
        <Seg label="Niveau de confiance" value={conf} options={[['0.8', '80 %'], ['0.9', '90 %'], ['0.95', '95 %'], ['0.99', '99 %']]} onChange={setConf} />
        <Seg label="σ" value={known ? 'k' : 'e'} options={[['e', 'estimé (Student)'], ['k', 'connu (normale)']]} onChange={(v) => setKnown(v === 'k')} />
        <Btn primary onClick={() => { setTotal((t) => ({ k: t.k + 100, ok: t.ok + ok })); setSeed((s) => s + 1); }}>100 nouveaux échantillons</Btn>
        <Legend items={[[pal.blue, 'contient μ'], [pal.margin, 'manque μ']]} />
        <Readout>
          ici : <b>{ok} %</b> des intervalles contiennent μ<br />
          cumul : <b>{total.k ? fr((100 * total.ok) / total.k, 1) : '—'} %</b> sur {total.k} intervalles<br />
          largeur moyenne : <b>{fr(ivs.reduce((s, i) => s + i.hi - i.lo, 0) / 100, 2)}</b>
        </Readout>
        <p className="small muted" style={{ margin: 0 }}>L'intervalle est x̄ ± q·s/√n. Le « 95 % » parle de la méthode, sur beaucoup d'échantillons, pas d'un intervalle en particulier.</p>
      </Controls>
    </div>
  );
}
