import { useEffect, useRef, useState } from 'react';
import { Btn, Check, Controls, Legend, Readout, Slider, Stage, fr, rng, usePalette } from './ui';

type Ball = { path: number[]; t: number; k: number };

function binom(n: number, k: number, p: number) {
  let c = 1;
  for (let i = 0; i < k; i++) c = (c * (n - i)) / (i + 1);
  return c * p ** k * (1 - p) ** (n - k);
}

export default function Galton() {
  const pal = usePalette();
  const [n, setN] = useState(12);
  const [p, setP] = useState(0.5);
  const [rate, setRate] = useState(25);
  const [showBin, setShowBin] = useState(true);
  const [showNormal, setShowNormal] = useState(true);
  const [running, setRunning] = useState(true);
  const [counts, setCounts] = useState<number[]>(() => Array(13).fill(0));
  const balls = useRef<Ball[]>([]);
  const cnt = useRef<number[]>(Array(13).fill(0));
  const canvas = useRef<HTMLCanvasElement>(null);
  const r = useRef(rng(42));
  const spawnAcc = useRef(0);
  const params = useRef({ n, p, showBin, showNormal, pal });
  params.current = { n, p, showBin, showNormal, pal };

  const reset = (nn = n) => { balls.current = []; cnt.current = Array(nn + 1).fill(0); setCounts([...cnt.current]); };
  useEffect(() => { reset(n); }, [n]);

  const dropMany = (m: number) => {
    const c = cnt.current;
    for (let i = 0; i < m; i++) { let k = 0; for (let j = 0; j < n; j++) if (r.current.u() < p) k++; c[k]++; }
    setCounts([...c]);
  };

  useEffect(() => {
    let raf = 0, last = performance.now(), lastSet = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const { n, p, pal } = params.current;
      if (running) {
        spawnAcc.current += dt * rate;
        while (spawnAcc.current >= 1) {
          spawnAcc.current -= 1;
          const path: number[] = [];
          let k = 0;
          for (let j = 0; j < n; j++) { const right = r.current.u() < p ? 1 : 0; path.push(right); k += right; }
          balls.current.push({ path, t: 0, k });
        }
        const speed = 7;
        const keep: Ball[] = [];
        for (const b of balls.current) {
          b.t += dt * speed;
          if (b.t >= n + 1.2) { cnt.current[b.k] = (cnt.current[b.k] ?? 0) + 1; } else keep.push(b);
        }
        balls.current = keep;
        if (now - lastSet > 120) { lastSet = now; setCounts([...cnt.current]); }
      }
      draw(canvas.current, n, p, pal);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [running, rate]);

  function draw(c: HTMLCanvasElement | null, n: number, p: number, pal: any) {
    if (!c) return;
    const rect = c.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio || 1);
    if (c.width !== Math.round(rect.width * dpr)) { c.width = Math.round(rect.width * dpr); c.height = Math.round(rect.height * dpr); }
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = rect.width, H = rect.height;
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const top = 30, boardH = H * 0.5, sp = Math.min((W - 40) / (n + 2), (boardH / n) * 1.5);
    const cx = W / 2, rowH = boardH / (n + 0.5);
    const pegX = (row: number, j: number) => cx + (j - row / 2) * sp;
    // pegs
    ctx.fillStyle = pal.ink3;
    for (let row = 0; row < n; row++) for (let j = 0; j <= row; j++) { ctx.beginPath(); ctx.arc(pegX(row, j), top + row * rowH + rowH * 0.5, Math.max(1.6, sp * 0.07), 0, Math.PI * 2); ctx.fill(); }
    // bins
    const binTop = top + n * rowH + rowH * 0.6, binBottom = H - 34;
    const binW = sp;
    const x0 = cx - ((n + 1) / 2) * binW;
    ctx.strokeStyle = pal.rule2; ctx.lineWidth = 1;
    for (let k = 0; k <= n + 1; k++) { ctx.beginPath(); ctx.moveTo(x0 + k * binW, binTop); ctx.lineTo(x0 + k * binW, binBottom); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(x0, binBottom); ctx.lineTo(x0 + (n + 1) * binW, binBottom); ctx.stroke();
    const total = cnt.current.reduce((a, b) => a + b, 0);
    const maxP = Math.max(...Array.from({ length: n + 1 }, (_, k) => binom(n, k, p)));
    const scale = (binBottom - binTop - 10) / maxP;
    // histogram (proportions)
    if (total > 0) {
      ctx.fillStyle = pal.blue;
      for (let k = 0; k <= n; k++) {
        const h = ((cnt.current[k] ?? 0) / total) * scale;
        ctx.globalAlpha = 0.85;
        ctx.fillRect(x0 + k * binW + 2, binBottom - h, binW - 4, h);
      }
      ctx.globalAlpha = 1;
    }
    if (params.current.showBin) {
      ctx.strokeStyle = pal.orange; ctx.lineWidth = 2.5;
      for (let k = 0; k <= n; k++) { const y = binBottom - binom(n, k, p) * scale; ctx.beginPath(); ctx.moveTo(x0 + k * binW + 3, y); ctx.lineTo(x0 + (k + 1) * binW - 3, y); ctx.stroke(); }
    }
    if (params.current.showNormal && n > 1) {
      const mu = n * p, sd = Math.sqrt(n * p * (1 - p));
      ctx.strokeStyle = pal.aqua; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.beginPath();
      for (let i = 0; i <= 200; i++) {
        const k = -0.5 + ((n + 1) * i) / 200;
        const dens = Math.exp(-((k - mu) ** 2) / (2 * sd * sd)) / (sd * Math.sqrt(2 * Math.PI));
        const x = x0 + (k + 0.5) * binW, y = binBottom - dens * scale;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke(); ctx.setLineDash([]);
    }
    // labels
    ctx.fillStyle = pal.ink2; ctx.font = '12px "Atkinson Hyperlegible Next", sans-serif'; ctx.textAlign = 'center';
    const stepLbl = n > 14 ? 2 : 1;
    for (let k = 0; k <= n; k += stepLbl) ctx.fillText(String(k), x0 + (k + 0.5) * binW, binBottom + 16);
    // balls in flight
    ctx.fillStyle = pal.orange;
    const rad = Math.max(2.5, sp * 0.16);
    for (const b of balls.current) {
      const row = Math.floor(b.t), f = b.t - row;
      let x: number, y: number;
      const rightsBefore = (r: number) => b.path.slice(0, Math.max(0, r)).reduce((a, v) => a + v, 0);
      if (row < n) {
        const xa = row === 0 ? cx : pegX(row - 1, rightsBefore(row - 1)) + (b.path[row - 1] ? 0.5 : -0.5) * sp;
        const xb = pegX(row, rightsBefore(row)) + (b.path[row] ? 0.5 : -0.5) * sp;
        x = xa + (xb - xa) * f;
        y = top + row * rowH + rowH * 0.5 - rad - 2 + rowH * f - Math.sin(Math.PI * f) * rowH * 0.25;
      } else {
        x = x0 + (b.k + 0.5) * binW;
        y = top + n * rowH + (f) * (binBottom - binTop);
      }
      ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
    }
  }

  const total = counts.reduce((a, b) => a + b, 0);
  const mean = total ? counts.reduce((s, c, k) => s + c * k, 0) / total : 0;
  const varE = total ? counts.reduce((s, c, k) => s + c * (k - mean) ** 2, 0) / total : 0;
  const tv = total ? 0.5 * counts.reduce((s, c, k) => s + Math.abs(c / total - binom(n, k, p)), 0) : 0;

  return (
    <div className="lab-grid">
      <Stage height={560} overlay={<>{total} billes arrivées</>}>
        <canvas ref={canvas} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Planche de Galton animée" />
      </Stage>
      <Controls>
        <Slider label="Rangées de clous n" value={n} min={2} max={24} step={1} onChange={(v) => setN(Math.round(v))} format={(v) => String(v)} />
        <Slider label="Probabilité d'aller à droite p" value={p} min={0.05} max={0.95} step={0.01} onChange={(v) => { setP(v); reset(); }} />
        <Slider label="Billes par seconde" value={rate} min={1} max={120} step={1} onChange={setRate} format={(v) => String(v)} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn primary onClick={() => setRunning((x) => !x)}>{running ? 'Pause' : 'Reprendre'}</Btn>
          <Btn onClick={() => dropMany(1000)}>+ 1 000 d'un coup</Btn>
          <Btn onClick={() => reset()}>Vider</Btn>
        </div>
        <Check label="Loi binomiale B(n, p)" checked={showBin} onChange={setShowBin} />
        <Check label="Gaussienne N(np, np(1 − p))" checked={showNormal} onChange={setShowNormal} />
        <Legend items={[[pal.blue, 'proportions observées'], [pal.orange, 'binomiale'], [pal.aqua, 'gaussienne', 'dash']]} />
        <Readout>
          moyenne : <b>{fr(mean)}</b> (théorie np = {fr(n * p)})<br />
          variance : <b>{fr(varE)}</b> (théorie np(1 − p) = {fr(n * p * (1 - p))})<br />
          écart à la binomiale (variation totale) : <b>{fr(tv, 3)}</b>
        </Readout>
      </Controls>
    </div>
  );
}
