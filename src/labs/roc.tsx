import { useMemo, useState } from 'react';
import { Controls, Legend, Readout, Slider, Stage, fr, rng, useCanvas, usePalette } from './ui';
import { Plot } from './plot';

/** A threshold on a score: the confusion matrix, precision and recall, and the ROC and PR curves it traces. */
export default function ROC() {
  const pal = usePalette();
  const [sep, setSep] = useState(1.6);
  const [prev, setPrev] = useState(0.3);
  const [thr, setThr] = useState(0.5);
  const N = 2000;
  const { scores, labels } = useMemo(() => {
    const r = rng(9), s: number[] = [], l: number[] = [];
    for (let i = 0; i < N; i++) { const y = r.u() < prev ? 1 : 0; const z = (y ? sep / 2 : -sep / 2) + r.n(); s.push(1 / (1 + Math.exp(-z))); l.push(y); }
    return { scores: s, labels: l };
  }, [sep, prev]);
  const conf = (t: number) => { let tp = 0, fp = 0, fn = 0, tn = 0; scores.forEach((s, i) => { const p = s >= t; if (p && labels[i]) tp++; else if (p) fp++; else if (labels[i]) fn++; else tn++; }); return { tp, fp, fn, tn }; };
  const curve = useMemo(() => Array.from({ length: 101 }, (_, k) => { const c = conf(k / 100); return { t: k / 100, tpr: c.tp / Math.max(1, c.tp + c.fn), fpr: c.fp / Math.max(1, c.fp + c.tn), prec: c.tp + c.fp ? c.tp / (c.tp + c.fp) : 1 }; }), [scores]);
  const auc = useMemo(() => { const s = [...curve].sort((a, b) => a.fpr - b.fpr); let a = 0; for (let i = 1; i < s.length; i++) a += (s[i].fpr - s[i - 1].fpr) * (s[i].tpr + s[i - 1].tpr) / 2; return a; }, [curve]);
  const c = conf(thr);
  const prec = c.tp / Math.max(1, c.tp + c.fp), rec = c.tp / Math.max(1, c.tp + c.fn), fpr = c.fp / Math.max(1, c.fp + c.tn);
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const h1 = H * 0.46;
    // score histograms
    const bins = 40, h0 = new Array(bins).fill(0), h1b = new Array(bins).fill(0);
    scores.forEach((s, i) => { const b = Math.min(bins - 1, Math.floor(s * bins)); if (labels[i]) h1b[b]++; else h0[b]++; });
    const mx = Math.max(...h0, ...h1b);
    const pl = new Plot(ctx, W, h1, pal, [0, 1], [0, mx * 1.05], [40, 14, 10, 24]);
    pl.axes({ xlabel: 'score du modèle', dy: 0 });
    pl.bars(h0.map((_, i) => (i + 0.5) / bins), h0, 1 / bins, pal.blue, 0.55);
    pl.bars(h1b.map((_, i) => (i + 0.5) / bins), h1b, 1 / bins, pal.orange, 0.55);
    pl.vline(thr, pal.ink, 2);
    pl.text('seuil', thr + 0.01, mx, pal.ink, 'left', 'top', 12, true);
    // ROC and PR
    ctx.save(); ctx.translate(0, h1);
    const half = W / 2;
    const r1 = new Plot(ctx, half, H - h1, pal, [0, 1], [0, 1], [40, 14, 14, 26]);
    r1.axes({ xlabel: 'taux de faux positifs', ylabel: 'rappel (TPR)' });
    r1.line([0, 1], [0, 1], pal.rule2, 1, [3, 3]);
    const sr = [...curve].sort((a, b) => a.fpr - b.fpr);
    r1.line(sr.map((p) => p.fpr), sr.map((p) => p.tpr), pal.violet, 2.5);
    r1.dot(fpr, rec, pal.ink, 6, '#fff');
    ctx.translate(half, 0);
    const r2 = new Plot(ctx, half, H - h1, pal, [0, 1], [0, 1], [40, 14, 14, 26]);
    r2.axes({ xlabel: 'rappel', ylabel: 'précision' });
    r2.hline(prev, pal.rule2, 1, [3, 3]);
    const sp = [...curve].sort((a, b) => a.tpr - b.tpr);
    r2.line(sp.map((p) => p.tpr), sp.map((p) => p.prec), pal.aqua, 2.5);
    r2.dot(rec, prec, pal.ink, 6, '#fff');
    ctx.restore();
  }, [pal, scores, thr, curve]);
  return (
    <div className="lab-grid">
      <Stage height={560}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Distributions des scores, courbes ROC et précision-rappel" />
      </Stage>
      <Controls>
        <Slider label="Seuil de décision" value={thr} min={0} max={1} step={0.01} onChange={setThr} />
        <Slider label="Séparation des classes" value={sep} min={0} max={5} onChange={setSep} />
        <Slider label="Part des positifs" value={prev} min={0.01} max={0.9} step={0.01} onChange={setPrev} format={(v) => `${Math.round(v * 100)} %`} />
        <Legend items={[[pal.blue, 'négatifs'], [pal.orange, 'positifs'], [pal.violet, 'ROC'], [pal.aqua, 'précision-rappel']]} />
        <table className="small num" style={{ margin: 0 }}>
          <thead><tr><th></th><th>prédit +</th><th>prédit −</th></tr></thead>
          <tbody><tr><th>vrai +</th><td><b>{c.tp}</b> VP</td><td>{c.fn} FN</td></tr><tr><th>vrai −</th><td>{c.fp} FP</td><td><b>{c.tn}</b> VN</td></tr></tbody>
        </table>
        <Readout>
          précision : <b>{fr(prec * 100, 1)} %</b>, rappel : <b>{fr(rec * 100, 1)} %</b><br />
          F1 : <b>{fr((2 * prec * rec) / Math.max(1e-9, prec + rec), 3)}</b>, accuracy : <b>{fr(((c.tp + c.tn) / N) * 100, 1)} %</b><br />
          AUC ROC : <b>{fr(auc, 3)}</b>
        </Readout>
      </Controls>
    </div>
  );
}
