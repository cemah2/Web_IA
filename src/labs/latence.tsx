import { useEffect, useRef, useState } from 'react';
import { Btn, Controls, Legend, Readout, Seg, Stage, fr, useCanvas, usePalette } from './ui';
import { forward, loadModel, type Model } from './cnncifar';

type Row = { batch: number; p50: number; p95: number; ips: number };
const BATCHES = [1, 2, 4, 8, 16, 32];

/** Latency against throughput: the MP5 model measured in your browser, next to the numbers of chapter B7 (PyTorch, CPU). */
export default function Latence() {
  const pal = usePalette();
  const [model, setModel] = useState<Model | null>(null);
  const [ref7, setRef7] = useState<any>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [threads, setThreads] = useState('1');
  const stop = useRef(false);
  useEffect(() => {
    loadModel().then(setModel);
    const b = import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : import.meta.env.BASE_URL + '/';
    fetch(`${b}wb/pre/latence_b7.json`).then((r) => (r.ok ? r.json() : null)).then(setRef7).catch(() => null);
  }, []);
  const measure = async () => {
    if (!model) return;
    setBusy(true); setRows([]); stop.current = false;
    const img = new Float32Array(3 * 32 * 32).map((_, i) => Math.sin(i * 0.37));
    const out: Row[] = [];
    for (const B of BATCHES) {
      const times: number[] = [];
      const reps = B <= 4 ? 25 : B <= 16 ? 12 : 6;
      for (let r = 0; r < reps && !stop.current; r++) {
        const t0 = performance.now();
        for (let k = 0; k < B; k++) forward(model, img.slice());
        times.push(performance.now() - t0);
        if (r % 3 === 2) await new Promise((res) => setTimeout(res, 0));
      }
      times.sort((a, b) => a - b);
      const p50 = times[Math.floor(times.length * 0.5)], p95 = times[Math.min(times.length - 1, Math.floor(times.length * 0.95))];
      out.push({ batch: B, p50, p95, ips: (B / p50) * 1000 });
      setRows([...out]);
    }
    setBusy(false);
  };
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const half = W / 2;
    const lx = (b: number) => Math.log2(b);
    const ref = ref7 ? BATCHES.filter((b) => ref7.grid[`${b},${threads}`]).map((b) => ({ batch: b, p50: ref7.grid[`${b},${threads}`].p50_ms, ips: ref7.grid[`${b},${threads}`].images_per_s })) : [];
    const ymax = Math.max(5, ...rows.map((r) => r.p95), ...ref.map((r) => r.p50)) * 1.1;
    const p1 = new Plot(ctx, half, H, pal, [0, 5.2], [0, ymax], [44, 12, 14, 26]);
    p1.axes({ xlabel: 'log₂ batch', ylabel: 'latence (ms)', dx: 0 });
    if (rows.length) { p1.line(rows.map((r) => lx(r.batch)), rows.map((r) => r.p50), pal.orange, 2.5); p1.line(rows.map((r) => lx(r.batch)), rows.map((r) => r.p95), pal.orange, 1.5, [5, 4]); rows.forEach((r) => p1.dot(lx(r.batch), r.p50, pal.orange, 4)); }
    if (ref.length) p1.line(ref.map((r) => lx(r.batch)), ref.map((r) => r.p50), pal.blue, 2.5);
    ctx.save(); ctx.translate(half, 0);
    const imax = Math.max(100, ...rows.map((r) => r.ips), ...ref.map((r) => r.ips)) * 1.1;
    const p2 = new Plot(ctx, half, H, pal, [0, 5.2], [0, imax], [52, 12, 14, 26]);
    p2.axes({ xlabel: 'log₂ batch', ylabel: 'images par seconde', dx: 0, dy: 0 });
    if (rows.length) p2.line(rows.map((r) => lx(r.batch)), rows.map((r) => r.ips), pal.orange, 2.5);
    if (ref.length) p2.line(ref.map((r) => lx(r.batch)), ref.map((r) => r.ips), pal.blue, 2.5);
    ctx.restore();
  }, [pal, rows, ref7, threads]);
  return (
    <div className="lab-grid">
      <Stage height={420}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Latence et débit selon la taille du batch" />
      </Stage>
      <Controls>
        <Btn primary onClick={measure} disabled={!model || busy}>{busy ? 'Mesure en cours…' : 'Mesurer dans mon navigateur'}</Btn>
        {ref7 && <Seg label="Référence B7 : threads PyTorch" value={threads} options={(ref7.threads as number[]).map((t) => [String(t), String(t)]) as any} onChange={setThreads} />}
        <Legend items={[[pal.orange, 'ton navigateur (JavaScript, p50)'], [pal.orange, 'p95', 'dash'], [pal.blue, 'chapitre B7 : PyTorch sur CPU (p50)']]} />
        {rows.length > 0 && (
          <table className="small num" style={{ margin: 0 }}>
            <thead><tr><th>batch</th><th>p50 (ms)</th><th>p95 (ms)</th><th>images/s</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.batch}><td>{r.batch}</td><td>{fr(r.p50, 1)}</td><td>{fr(r.p95, 1)}</td><td>{fr(r.ips, 0)}</td></tr>)}</tbody>
          </table>
        )}
        <Readout>La latence est le temps d'une requête ; le débit, le nombre d'images traitées par seconde. Grouper en batch améliore le débit quand le matériel calcule en parallèle (PyTorch) ; notre JavaScript traite les images une par une, d'où un débit plat.</Readout>
      </Controls>
    </div>
  );
}

import { Plot } from './plot';
