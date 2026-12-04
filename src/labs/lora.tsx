import { useMemo, useState } from 'react';
import { Controls, Legend, Readout, Slider, Stage, fr, rng, useCanvas, usePalette } from './ui';
import { Plot } from './plot';

/** LoRA: approximate a weight update ΔW (d × d) by B·A of rank r; the error follows the discarded singular values. */
export default function LoRA() {
  const pal = usePalette();
  const [r, setR] = useState(4);
  const [d, setD] = useState(48);
  const [trueRank, setTrueRank] = useState(6);
  const [noise, setNoise] = useState(0.05);
  const { dW, svals } = useMemo(() => {
    const g = rng(5);
    const U = Array.from({ length: d }, () => Array.from({ length: trueRank }, () => g.n()));
    const V = Array.from({ length: trueRank }, () => Array.from({ length: d }, () => g.n()));
    const s = Array.from({ length: trueRank }, (_, k) => 3 / (k + 1));
    const M = Array.from({ length: d }, (_, i) => Array.from({ length: d }, (_, j) => U[i].reduce((t, u, k) => t + u * s[k] * V[k][j], 0) / d + noise * g.n() / Math.sqrt(d)));
    // singular values by power iteration on MᵀM with deflation
    const vals: number[] = [];
    let A = M.map((row) => [...row]);
    for (let k = 0; k < Math.min(d, 24); k++) {
      let v = Array.from({ length: d }, () => g.n());
      for (let it = 0; it < 40; it++) {
        const Av = A.map((row) => row.reduce((t, x, j) => t + x * v[j], 0));
        const AtAv = Array.from({ length: d }, (_, j) => A.reduce((t, row, i) => t + row[j] * Av[i], 0));
        const nn = Math.hypot(...AtAv) || 1; v = AtAv.map((x) => x / nn);
      }
      const u = A.map((row) => row.reduce((t, x, j) => t + x * v[j], 0));
      const sv = Math.hypot(...u); vals.push(sv);
      if (sv < 1e-9) break;
      A = A.map((row, i) => row.map((x, j) => x - u[i] * v[j]));
    }
    return { dW: M, svals: vals };
  }, [d, trueRank, noise]);
  const total = svals.reduce((s, v) => s + v * v, 0);
  const kept = svals.slice(0, r).reduce((s, v) => s + v * v, 0);
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    // the shapes: W (d × d) frozen, B (d × r), A (r × d)
    const sc = Math.min(3.2, (H * 0.45) / d), y0 = 30;
    const box = (x: number, w: number, h: number, c: string, label: string, fill = 0.18) => { ctx.fillStyle = c; ctx.globalAlpha = fill; ctx.fillRect(x, y0, w, h); ctx.globalAlpha = 1; ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.strokeRect(x, y0, w, h); ctx.fillStyle = pal.ink2; ctx.font = '12px "Atkinson Hyperlegible Next", sans-serif'; ctx.textAlign = 'center'; ctx.fillText(label, x + w / 2, y0 + h + 16); };
    let x = 20;
    box(x, d * sc, d * sc, pal.ink3, `W gelée (${d} × ${d})`, 0.08); x += d * sc + 30;
    ctx.fillStyle = pal.ink; ctx.font = '700 22px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('+', x - 15, y0 + (d * sc) / 2 + 8);
    box(x, Math.max(4, r * sc), d * sc, pal.orange, `B (${d} × ${r})`); x += Math.max(4, r * sc) + 16;
    ctx.fillStyle = pal.ink; ctx.fillText('×', x - 8, y0 + (d * sc) / 2 + 8);
    box(x, d * sc, Math.max(4, r * sc), pal.orange, `A (${r} × ${d})`);
    // singular values
    ctx.save(); ctx.translate(0, H * 0.5);
    const pl = new Plot(ctx, W, H * 0.5, pal, [0.5, svals.length + 0.5], [0, Math.max(...svals) * 1.1], [40, 12, 14, 24]);
    pl.axes({ xlabel: 'rang k', ylabel: 'valeur singulière σₖ de ΔW', dx: 0 });
    pl.bars(svals.map((_, i) => i + 1), svals.slice(0, r), 0.8, pal.orange, 0.85);
    pl.bars(svals.map((_, i) => i + 1 + r).slice(0, svals.length - r), svals.slice(r), 0.8, pal.ink3, 0.4);
    ctx.restore();
  }, [pal, d, r, svals]);
  return (
    <div className="lab-grid">
      <Stage height={500}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Matrices de LoRA et valeurs singulières de la mise à jour" />
      </Stage>
      <Controls>
        <Slider label="Rang r de LoRA" value={r} min={1} max={16} step={1} onChange={(v) => setR(Math.round(v))} format={(v) => String(v)} />
        <Slider label="Dimension d de la couche" value={d} min={16} max={96} step={8} onChange={(v) => setD(Math.round(v))} format={(v) => String(v)} />
        <Slider label="Rang « vrai » de la mise à jour" value={trueRank} min={1} max={16} step={1} onChange={(v) => setTrueRank(Math.round(v))} format={(v) => String(v)} />
        <Slider label="Bruit dans ΔW" value={noise} min={0} max={0.5} onChange={setNoise} />
        <Legend items={[[pal.orange, 'gardé par B·A'], [pal.ink3, 'perdu']]} />
        <Readout>
          paramètres entraînés : <b>{2 * d * r}</b> au lieu de <b>{d * d}</b> ({fr((200 * r) / d, 1)} %)<br />
          énergie de ΔW gardée (Σσ² des r premiers) : <b>{fr((kept / total) * 100, 1)} %</b><br />
          erreur ‖ΔW − BA‖<sub>F</sub> optimale : <b>{fr(Math.sqrt(Math.max(0, total - kept)), 3)}</b>
        </Readout>
        <p className="small muted" style={{ margin: 0 }}>Eckart-Young : la meilleure approximation de rang r garde les r plus grandes valeurs singulières. LoRA parie que la mise à jour utile d'un fine-tuning a un petit rang.</p>
      </Controls>
    </div>
  );
}

export const _dw = 0;
