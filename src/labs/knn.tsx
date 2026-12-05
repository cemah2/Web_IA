import { useMemo, useState } from 'react';
import { Btn, Controls, Legend, Readout, Seg, Slider, Stage, fr, rng, useCanvas, usePalette } from './ui';
import { Plot, field, midTone } from './plot';

type Pt = { x: number; y: number; c: number };
function blobs(seed: number, noise: number): Pt[] {
  const r = rng(seed), out: Pt[] = [];
  const centers = [[-1, -0.6, 0], [1, 0.7, 1], [0.9, -1.1, 0], [-0.8, 1.1, 1]];
  for (let i = 0; i < 120; i++) { const c = centers[i % 4]; out.push({ x: c[0] + r.n() * noise, y: c[1] + r.n() * noise, c: c[2] }); }
  return out;
}

/** k nearest neighbours: the label of a point is the vote of its k closest training points. */
export default function KNN() {
  const pal = usePalette();
  const [k, setK] = useState(5);
  const [metric, setMetric] = useState<'l2' | 'l1' | 'linf'>('l2');
  const [noise, setNoise] = useState(0.55);
  const [seed, setSeed] = useState(2);
  const [extra, setExtra] = useState<Pt[]>([]);
  const [brush, setBrush] = useState(0);
  const [kx, setKx] = useState(0), [ky, setKy] = useState(0);
  const [probe, setProbe] = useState<[number, number] | null>([0.1, 0.1]);
  const pts = useMemo(() => [...blobs(seed, noise), ...extra], [seed, noise, extra]);
  const dist = (ax: number, ay: number, bx: number, by: number) => (metric === 'l2' ? Math.hypot(ax - bx, ay - by) : metric === 'l1' ? Math.abs(ax - bx) + Math.abs(ay - by) : Math.max(Math.abs(ax - bx), Math.abs(ay - by)));
  const vote = (x: number, y: number, skip = -1) => {
    const d = pts.map((p, i) => [i === skip ? Infinity : dist(x, y, p.x, p.y), p.c]).sort((a, b) => a[0] - b[0]).slice(0, k);
    return d.reduce((s, q) => s + q[1], 0) / k;
  };
  const loo = useMemo(() => pts.reduce((s, p, i) => s + (((vote(p.x, p.y, i) > 0.5 ? 1 : 0) === p.c) ? 1 : 0), 0) / pts.length, [pts, k, metric]);
  const train = useMemo(() => pts.reduce((s, p) => s + (((vote(p.x, p.y) > 0.5 ? 1 : 0) === p.c) ? 1 : 0), 0) / pts.length, [pts, k, metric]);
  const view: [number, number] = [-3, 3];
  const ref = useCanvas((ctx, W, H) => {
    const asp = W / H;
    const pl = new Plot(ctx, W, H, pal, [view[0] * asp * 0.85, view[1] * asp * 0.85], [-2.6, 2.6], [30, 10, 10, 22]);
    pl.clear();
    field(pl, (x, y) => vote(x, y), pal.blue, pal.orange, midTone(pal), 70, 0.85);
    pl.axes({ grid: false });
    for (const p of pts) pl.dot(p.x, p.y, p.c ? pal.orange : pal.blue, 4.5, pal.dark ? '#0b1027' : '#fff');
    if (probe) {
      const nn = pts.map((p) => ({ p, d: dist(probe[0], probe[1], p.x, p.y) })).sort((a, b) => a.d - b.d).slice(0, k);
      ctx.strokeStyle = pal.ink; ctx.lineWidth = 1.2;
      for (const { p } of nn) { ctx.beginPath(); ctx.moveTo(pl.X(probe[0]), pl.Y(probe[1])); ctx.lineTo(pl.X(p.x), pl.Y(p.y)); ctx.stroke(); }
      const R = nn[nn.length - 1].d;
      ctx.setLineDash([4, 4]); ctx.beginPath();
      if (metric === 'l2') ctx.arc(pl.X(probe[0]), pl.Y(probe[1]), pl.X(R) - pl.X(0), 0, Math.PI * 2);
      else if (metric === 'linf') ctx.rect(pl.X(probe[0] - R), pl.Y(probe[1] + R), pl.X(R) - pl.X(-R), pl.Y(-R) - pl.Y(R));
      else { ctx.moveTo(pl.X(probe[0] + R), pl.Y(probe[1])); ctx.lineTo(pl.X(probe[0]), pl.Y(probe[1] + R)); ctx.lineTo(pl.X(probe[0] - R), pl.Y(probe[1])); ctx.lineTo(pl.X(probe[0]), pl.Y(probe[1] - R)); ctx.closePath(); }
      ctx.stroke(); ctx.setLineDash([]);
      pl.dot(probe[0], probe[1], pal.ink, 6, '#fff');
    }
  }, [pal, pts, k, metric, probe]);
  return (
    <div className="lab-grid">
      <Stage height={520} overlay={<>Clic : {brush === 2 ? 'déplacer la sonde' : `ajouter un point de classe ${brush}`}</>}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block', cursor: 'crosshair' }} aria-label="Frontière des k plus proches voisins"
          onClick={(e) => {
            const rc = (e.target as HTMLCanvasElement).getBoundingClientRect(), W = rc.width, H = rc.height, asp = W / H;
            const x = -3 * asp * 0.85 + ((e.clientX - rc.left - 30) / (W - 40)) * 6 * asp * 0.85, y = 2.6 - ((e.clientY - rc.top - 10) / (H - 32)) * 5.2;
            if (brush === 2) setProbe([x, y]); else setExtra((a) => [...a, { x, y, c: brush }]);
          }} />
      </Stage>
      <Controls>
        <Slider label="k (nombre de voisins)" value={k} min={1} max={51} step={2} onChange={(v) => setK(Math.round(v))} format={(v) => String(v)} />
        <Seg label="Distance" value={metric} options={[['l2', 'euclidienne'], ['l1', 'Manhattan'], ['linf', 'max']]} onChange={setMetric} />
        <Slider label="Dispersion des nuages" value={noise} min={0.15} max={1.2} onChange={setNoise} />
        <Seg label="Le clic…" value={String(brush) as '0' | '1' | '2'} options={[['2', 'place la sonde'], ['0', 'ajoute un bleu'], ['1', 'ajoute un orange']]} onChange={(v) => setBrush(Number(v))} />
        <details className="kbd-alt">
          <summary>Placer au clavier</summary>
          <Slider label="x" value={kx} min={-4} max={4} step={0.05} onChange={setKx} />
          <Slider label="y" value={ky} min={-2.6} max={2.6} step={0.05} onChange={setKy} />
          <Btn onClick={() => { if (brush === 2) setProbe([kx, ky]); else setExtra((a) => [...a, { x: kx, y: ky, c: brush }]); }}>{brush === 2 ? 'Placer la sonde ici' : 'Ajouter le point ici'}</Btn>
        </details>
        <div style={{ display: 'flex', gap: 6 }}><Btn onClick={() => setSeed((s) => s + 1)}>Nouveaux points</Btn><Btn onClick={() => setExtra([])}>Retirer mes points</Btn></div>
        <Legend items={[[pal.blue, 'classe 0'], [pal.orange, 'classe 1']]} />
        <Readout>
          précision sur l'entraînement : <b>{fr(train * 100, 1)} %</b><br />
          précision « leave-one-out » : <b>{fr(loo * 100, 1)} %</b>
        </Readout>
        <p className="small muted" style={{ margin: 0 }}>Avec k = 1, l'entraînement est parfait mais la frontière épouse le bruit : comparer les deux précisions, c'est voir l'overfitting.</p>
      </Controls>
    </div>
  );
}
