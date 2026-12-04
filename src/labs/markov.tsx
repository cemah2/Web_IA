import { useEffect, useRef, useState } from 'react';
import { Btn, Controls, Readout, Slider, Stage, fr, rng, usePalette } from './ui';

const NAMES = ['Soleil', 'Nuages', 'Pluie'];
/** A 3-state Markov chain: walkers jump along the arrows; their distribution forgets the start and reaches π = πP. */
export default function Markov() {
  const pal = usePalette();
  const [P, setP] = useState([[0.7, 0.2, 0.1], [0.3, 0.4, 0.3], [0.2, 0.4, 0.4]]);
  const [start, setStart] = useState(0);
  const [running, setRunning] = useState(true);
  const [step, setStep] = useState(0);
  const walkers = useRef<{ s: number; prev: number; t: number }[]>([]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const r = useRef(rng(8));
  const hist = useRef<number[][]>([]);
  const reset = () => { walkers.current = Array.from({ length: 300 }, () => ({ s: start, prev: start, t: 1 })); hist.current = [[0, 0, 0].map((_, i) => (i === start ? 1 : 0))]; setStep(0); };
  useEffect(reset, [start]);
  const setRow = (i: number, j: number, v: number) => setP((M) => M.map((row, a) => {
    if (a !== i) return row;
    const others = [0, 1, 2].filter((k) => k !== j), rest = 1 - v, sumO = row[others[0]] + row[others[1]] || 1;
    const out = [...row]; out[j] = v; out[others[0]] = (row[others[0]] / sumO) * rest; out[others[1]] = (row[others[1]] / sumO) * rest; return out;
  }));
  // stationary distribution by power iteration
  let pi = [1 / 3, 1 / 3, 1 / 3];
  for (let k = 0; k < 500; k++) pi = [0, 1, 2].map((j) => pi.reduce((s, x, i) => s + x * P[i][j], 0));
  useEffect(() => {
    let raf = 0, last = performance.now(), acc = 0;
    const loop = (now: number) => {
      const dt = (now - last) / 1000; last = now;
      if (running) {
        acc += dt;
        for (const w of walkers.current) w.t = Math.min(1, w.t + dt * 1.6);
        if (acc > 0.75) {
          acc = 0;
          for (const w of walkers.current) {
            const u = r.current.u(); let c = 0, nxt = 2;
            for (let j = 0; j < 3; j++) { c += P[w.s][j]; if (u < c) { nxt = j; break; } }
            w.prev = w.s; w.s = nxt; w.t = 0;
          }
          const counts = [0, 0, 0]; walkers.current.forEach((w) => counts[w.s]++);
          hist.current.push(counts.map((c) => c / walkers.current.length));
          setStep((s) => s + 1);
        }
      }
      draw();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running, P, pal]);
  function draw() {
    const c = canvas.current; if (!c) return;
    const rect = c.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    if (c.width !== Math.round(rect.width * dpr)) { c.width = Math.round(rect.width * dpr); c.height = Math.round(rect.height * dpr); }
    const ctx = c.getContext('2d')!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = rect.width, H = rect.height;
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const gw = W * 0.58, cx = gw / 2, cy = H / 2 - 10, R = Math.min(gw, H) * 0.32;
    const pos = [0, 1, 2].map((i) => [cx + R * Math.cos(-Math.PI / 2 + (i * 2 * Math.PI) / 3), cy + R * Math.sin(-Math.PI / 2 + (i * 2 * Math.PI) / 3)]);
    const colors = [pal.yellow, pal.blue, pal.violet];
    // arrows
    for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
      const p = P[i][j]; if (p < 0.005) continue;
      ctx.strokeStyle = pal.ink3; ctx.globalAlpha = 0.25 + 0.7 * p; ctx.lineWidth = 1 + 7 * p;
      ctx.beginPath();
      if (i === j) { const [x, y] = pos[i]; const dx = x - cx, dy = y - cy, n = Math.hypot(dx, dy); ctx.arc(x + (dx / n) * 42, y + (dy / n) * 42, 20, 0, Math.PI * 2); }
      else { const [x1, y1] = pos[i], [x2, y2] = pos[j]; const mx = (x1 + x2) / 2 + (y2 - y1) * 0.18, my = (y1 + y2) / 2 - (x2 - x1) * 0.18; ctx.moveTo(x1, y1); ctx.quadraticCurveTo(mx, my, x2, y2); ctx.fillStyle = pal.ink2; ctx.globalAlpha = 1; ctx.font = '12px "Atkinson Hyperlegible Next", sans-serif'; ctx.fillText(fr(p), mx * 0.9 + ((x1 + x2) / 2) * 0.1 - 10, my); }
      ctx.stroke(); ctx.globalAlpha = 1;
    }
    for (let i = 0; i < 3; i++) {
      const [x, y] = pos[i];
      ctx.fillStyle = pal.paper; ctx.strokeStyle = colors[i]; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 34, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = pal.ink; ctx.font = '700 13px "Atkinson Hyperlegible Next", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(NAMES[i], x, y);
    }
    // walkers
    walkers.current.forEach((w, k) => {
      const a = pos[w.prev], b = pos[w.s], e = w.t * w.t * (3 - 2 * w.t);
      const jit = [Math.cos(k * 2.4) * 20 * Math.sqrt((k % 17) / 17), Math.sin(k * 2.4) * 20 * Math.sqrt((k % 17) / 17)];
      const x = a[0] + (b[0] - a[0]) * e + jit[0], y = a[1] + (b[1] - a[1]) * e + jit[1] - Math.sin(Math.PI * e) * 30;
      ctx.fillStyle = colors[w.s]; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
    });
    // distribution over time
    const x0 = gw + 20, w = W - x0 - 20, h = H - 70, y0 = 30;
    ctx.strokeStyle = pal.rule; ctx.strokeRect(x0, y0, w, h);
    const hs = hist.current.slice(-40);
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = colors[i]; ctx.lineWidth = 2.5; ctx.beginPath();
      hs.forEach((d, k) => { const x = x0 + (k / 39) * w, y = y0 + h - d[i] * h; if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); });
      ctx.stroke();
      ctx.setLineDash([5, 4]); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(x0, y0 + h - pi[i] * h); ctx.lineTo(x0 + w, y0 + h - pi[i] * h); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.fillStyle = pal.ink2; ctx.font = '12px "Atkinson Hyperlegible Next", sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('part des marcheurs dans chaque état (pointillés : π)', x0, y0 - 10);
  }
  const counts = [0, 0, 0]; walkers.current.forEach((w) => counts[w.s]++);
  return (
    <div className="lab-grid">
      <Stage height={500} overlay={<>300 marcheurs, pas {step}</>}>
        <canvas ref={canvas} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Chaîne de Markov à trois états" />
      </Stage>
      <Controls>
        <h3>Matrice de transition P (chaque ligne somme à 1)</h3>
        {[0, 1, 2].map((i) => (
          <div key={i}>
            <p className="small" style={{ margin: '.3rem 0 0' }}><b>Depuis {NAMES[i]}</b></p>
            {[0, 1, 2].map((j) => <Slider key={j} label={`vers ${NAMES[j]}`} value={P[i][j]} min={0} max={1} step={0.01} onChange={(v) => setRow(i, j, v)} />)}
          </div>
        ))}
        <div className="seg">{NAMES.map((n, i) => <button key={i} aria-pressed={start === i} onClick={() => setStart(i)}>Départ : {n}</button>)}</div>
        <div style={{ display: 'flex', gap: 6 }}><Btn primary onClick={() => setRunning((x) => !x)}>{running ? 'Pause' : 'Reprendre'}</Btn><Btn onClick={reset}>Recommencer</Btn></div>
        <Readout>
          π stationnaire = (<b>{pi.map((x) => fr(x)).join(' ; ')}</b>)<br />
          marcheurs : {counts.map((c) => fr(c / 300)).join(' ; ')}
        </Readout>
      </Controls>
    </div>
  );
}
