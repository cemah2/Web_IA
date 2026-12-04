import { useMemo, useState } from 'react';
import { Check, Controls, Legend, Readout, Slider, Stage, fr, rng, useCanvas, usePalette } from './ui';
import { Plot } from './plot';

/** Two groups, one score, one or two thresholds: demographic parity, equal opportunity, and why they conflict. */
export default function Equite() {
  const pal = usePalette();
  const [baseA, setBaseA] = useState(0.45);
  const [baseB, setBaseB] = useState(0.25);
  const [shift, setShift] = useState(0.6);
  const [tA, setTA] = useState(0.5);
  const [tB, setTB] = useState(0.5);
  const [linked, setLinked] = useState(true);
  const groups = useMemo(() => {
    const r = rng(21);
    const mk = (base: number, off: number) => Array.from({ length: 3000 }, () => { const y = r.u() < base ? 1 : 0; const z = (y ? 1 : -1) + off + r.n() * 1.1; return { y, s: 1 / (1 + Math.exp(-z)) }; });
    return { A: mk(baseA, 0), B: mk(baseB, -shift) };
  }, [baseA, baseB, shift]);
  const stats = (g: { y: number; s: number }[], t: number) => {
    let tp = 0, fp = 0, fn = 0, tn = 0;
    for (const p of g) { const pr = p.s >= t; if (pr && p.y) tp++; else if (pr) fp++; else if (p.y) fn++; else tn++; }
    return { sel: (tp + fp) / g.length, tpr: tp / Math.max(1, tp + fn), fpr: fp / Math.max(1, fp + tn), prec: tp / Math.max(1, tp + fp), acc: (tp + tn) / g.length };
  };
  const tb = linked ? tA : tB;
  const a = stats(groups.A, tA), b = stats(groups.B, tb);
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const half = H / 2;
    [['A', groups.A, tA, pal.blue], ['B', groups.B, tb, pal.violet]].forEach(([name, g, t, c], k) => {
      ctx.save(); ctx.translate(0, k * half);
      const bins = 30, h1 = new Array(bins).fill(0), h0 = new Array(bins).fill(0);
      for (const p of g as any[]) { const i = Math.min(bins - 1, Math.floor(p.s * bins)); (p.y ? h1 : h0)[i]++; }
      const mx = Math.max(...h0, ...h1);
      const pl = new Plot(ctx, W, half, pal, [0, 1], [0, mx * 1.1], [40, 12, 18, 24]);
      pl.axes({ xlabel: 'score', dy: 0 });
      pl.bars(h0.map((_, i) => (i + 0.5) / bins), h0, 1 / bins, pal.ink3, 0.4);
      pl.bars(h1.map((_, i) => (i + 0.5) / bins), h1, 1 / bins, c as string, 0.75);
      pl.vline(t as number, pal.ink, 2.5);
      pl.text(`groupe ${name}`, 0.01, mx * 1.05, pal.ink, 'left', 'top', 13, true);
      ctx.restore();
    });
  }, [pal, groups, tA, tb]);
  return (
    <div className="lab-grid">
      <Stage height={500}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Scores et seuils de deux groupes" />
      </Stage>
      <Controls>
        <Slider label="Taux de positifs réels, groupe A" value={baseA} min={0.05} max={0.9} step={0.01} onChange={setBaseA} format={(v) => `${Math.round(v * 100)} %`} />
        <Slider label="Taux de positifs réels, groupe B" value={baseB} min={0.05} max={0.9} step={0.01} onChange={setBaseB} format={(v) => `${Math.round(v * 100)} %`} />
        <Slider label="Décalage des scores du groupe B" value={shift} min={-1} max={1.5} onChange={setShift} />
        <Check label="Un seul seuil pour les deux groupes" checked={linked} onChange={setLinked} />
        <Slider label={linked ? 'Seuil' : 'Seuil du groupe A'} value={tA} min={0.05} max={0.95} step={0.01} onChange={setTA} />
        {!linked && <Slider label="Seuil du groupe B" value={tB} min={0.05} max={0.95} step={0.01} onChange={setTB} />}
        <Legend items={[[pal.ink3, 'vrais négatifs'], [pal.blue, 'positifs (A)'], [pal.violet, 'positifs (B)']]} />
        <table className="small num" style={{ margin: 0 }}>
          <thead><tr><th></th><th>A</th><th>B</th><th>écart</th></tr></thead>
          <tbody>
            {[['taux de sélection', a.sel, b.sel, 'parité démographique'], ['rappel (TPR)', a.tpr, b.tpr, 'égalité des chances'], ['faux positifs (FPR)', a.fpr, b.fpr, 'égalité des cotes'], ['précision', a.prec, b.prec, 'calibrage']].map(([l, x, y, n]) => (
              <tr key={l as string} title={n as string}><td>{l}</td><td>{fr((x as number) * 100, 0)} %</td><td>{fr((y as number) * 100, 0)} %</td><td><b>{fr(Math.abs((x as number) - (y as number)) * 100, 0)}</b></td></tr>
            ))}
          </tbody>
        </table>
        <p className="small muted" style={{ margin: 0 }}>Quand les taux de positifs réels diffèrent, aucun seuil ne rend toutes les lignes égales à la fois : il faut choisir quel critère d'équité compte (B6, et l'audit du mini-projet MP3).</p>
      </Controls>
    </div>
  );
}

export const _r = Readout;
