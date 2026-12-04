import { useMemo, useState } from 'react';
import { Controls, Legend, Readout, Slider, Stage, fr, rng, useCanvas, usePalette } from './ui';

/** Bayes in counts: 1 000 people, a rare condition and an imperfect test. What does a positive result mean? */
export default function BayesEffectifs() {
  const pal = usePalette();
  const [prev, setPrev] = useState(0.02);
  const [sens, setSens] = useState(0.95);
  const [spec, setSpec] = useState(0.9);
  const [sortPos, setSortPos] = useState(true);
  const N = 1000;
  const people = useMemo(() => {
    const r = rng(4);
    const sick = Math.round(prev * N), tp = Math.round(sick * sens), fp = Math.round((N - sick) * (1 - spec));
    const arr: { sick: boolean; pos: boolean; k: number }[] = [];
    for (let i = 0; i < N; i++) {
      const s = i < sick;
      const pos = s ? i < tp : i - sick < fp;
      arr.push({ sick: s, pos, k: r.u() });
    }
    return arr;
  }, [prev, sens, spec]);
  const order = useMemo(() => {
    const a = [...people];
    if (sortPos) a.sort((x, y) => Number(y.pos) - Number(x.pos) || Number(y.sick) - Number(x.sick));
    else a.sort((x, y) => x.k - y.k);
    return a;
  }, [people, sortPos]);
  const sick = people.filter((p) => p.sick).length;
  const tp = people.filter((p) => p.sick && p.pos).length, fp = people.filter((p) => !p.sick && p.pos).length;
  const fn = sick - tp, tn = N - sick - fp;
  const ppv = tp / Math.max(1, tp + fp), npv = tn / Math.max(1, tn + fn);
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const cols = 40, rows = 25, cell = Math.min((W - 30) / cols, (H - 30) / rows), ox = (W - cell * cols) / 2, oy = (H - cell * rows) / 2;
    order.forEach((p, i) => {
      const c = i % cols, r = Math.floor(i / cols);
      const x = ox + c * cell + cell / 2, y = oy + r * cell + cell / 2;
      ctx.beginPath();
      if (p.sick) { ctx.fillStyle = pal.orange; ctx.rect(x - cell * 0.36, y - cell * 0.36, cell * 0.72, cell * 0.72); ctx.fill(); }
      else { ctx.fillStyle = pal.rule2; ctx.arc(x, y, cell * 0.33, 0, Math.PI * 2); ctx.fill(); }
      if (p.pos) { ctx.strokeStyle = pal.blue; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, cell * 0.47, 0, Math.PI * 2); ctx.stroke(); }
    });
  }, [pal, order]);
  return (
    <div className="lab-grid">
      <Stage height={500} overlay={<>1 000 personnes : chaque symbole en est une</>}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Grille de 1 000 personnes, malades et testées" />
      </Stage>
      <Controls>
        <Slider label="Prévalence P(M)" value={prev} min={0.001} max={0.5} step={0.001} onChange={setPrev} format={(v) => `${fr(v * 100, 1)} %`} />
        <Slider label="Sensibilité P(+ | M)" value={sens} min={0.5} max={1} step={0.005} onChange={setSens} format={(v) => `${fr(v * 100, 1)} %`} />
        <Slider label="Spécificité P(− | non M)" value={spec} min={0.5} max={1} step={0.005} onChange={setSpec} format={(v) => `${fr(v * 100, 1)} %`} />
        <label className="ctl" style={{ display: 'flex', gap: '.5rem', alignItems: 'center', color: 'var(--ink-2)' }}><input type="checkbox" checked={sortPos} onChange={(e) => setSortPos(e.target.checked)} /> Ranger les positifs en premier</label>
        <Legend items={[[pal.orange, 'malade (carré)'], [pal.rule2, 'pas malade (rond)'], [pal.blue, 'test positif (anneau)']]} />
        <Readout>
          vrais positifs <b>{tp}</b>, faux positifs <b>{fp}</b><br />
          faux négatifs <b>{fn}</b>, vrais négatifs <b>{tn}</b><br />
          P(M | +) = {tp} / ({tp} + {fp}) = <b>{fr(ppv * 100, 1)} %</b><br />
          P(non M | −) = <b>{fr(npv * 100, 2)} %</b>
        </Readout>
        <p className="small muted" style={{ margin: 0 }}>Bayes : P(M | +) = P(+ | M) P(M) / P(+). Ici P(+) = {fr(((tp + fp) / N) * 100, 1)} %.</p>
      </Controls>
    </div>
  );
}
