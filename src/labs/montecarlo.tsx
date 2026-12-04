import { useEffect, useRef, useState } from 'react';
import { Btn, Controls, Readout, Seg, Stage, fr, rng, usePalette } from './ui';

type Mode = 'pi' | 'integrale';
/** Monte Carlo: estimate π (or an integral) by throwing random points; the error shrinks like 1/√N. */
export default function MonteCarlo() {
  const pal = usePalette();
  const [mode, setMode] = useState<Mode>('pi');
  const [running, setRunning] = useState(true);
  const pts = useRef<{ x: number; y: number; in: boolean }[]>([]);
  const errs = useRef<[number, number][]>([]);
  const [n, setN] = useState(0);
  const r = useRef(rng(12));
  const canvas = useRef<HTMLCanvasElement>(null);
  const f = (x: number) => Math.exp(-x * x) * 1; // ∫₀¹ e^{−x²} dx
  const truth = mode === 'pi' ? Math.PI : 0.7468241328124271;
  const reset = () => { pts.current = []; errs.current = []; setN(0); };
  useEffect(reset, [mode]);
  const add = (k: number) => {
    for (let i = 0; i < k; i++) {
      const x = r.current.u(), y = r.current.u();
      const inside = mode === 'pi' ? x * x + y * y <= 1 : y <= f(x);
      pts.current.push({ x, y, in: inside });
    }
    const N = pts.current.length, I = pts.current.filter((p) => p.in).length;
    const est = mode === 'pi' ? (4 * I) / N : I / N;
    errs.current.push([N, Math.abs(est - truth)]);
    setN(N);
  };
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => { if (pts.current.length < 20000) add(Math.max(5, Math.floor(pts.current.length / 20))); }, 60);
    return () => clearInterval(id);
  }, [running, mode]);
  useEffect(() => {
    const c = canvas.current; if (!c) return;
    const rect = c.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    c.width = Math.round(rect.width * dpr); c.height = Math.round(rect.height * dpr);
    const ctx = c.getContext('2d')!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const W = rect.width, H = rect.height;
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const S = Math.min(W * 0.5, H) - 40, ox = 20, oy = (H - S) / 2;
    ctx.strokeStyle = pal.ink3; ctx.strokeRect(ox, oy, S, S);
    for (const p of pts.current.slice(-8000)) { ctx.fillStyle = p.in ? pal.orange : pal.blue; ctx.globalAlpha = 0.7; ctx.fillRect(ox + p.x * S - 1, oy + (1 - p.y) * S - 1, 2, 2); }
    ctx.globalAlpha = 1; ctx.strokeStyle = pal.ink; ctx.lineWidth = 2; ctx.beginPath();
    for (let i = 0; i <= 200; i++) { const x = i / 200, y = mode === 'pi' ? Math.sqrt(Math.max(0, 1 - x * x)) : f(x); if (i) ctx.lineTo(ox + x * S, oy + (1 - y) * S); else ctx.moveTo(ox + x * S, oy + (1 - y) * S); }
    ctx.stroke();
    // log-log error
    const x0 = ox + S + 50, w = W - x0 - 20, h = S, y0 = oy;
    ctx.strokeStyle = pal.rule; ctx.lineWidth = 1; ctx.strokeRect(x0, y0, w, h);
    const lx = (v: number) => x0 + ((Math.log10(v) - 1) / 3.4) * w, ly = (e: number) => y0 + ((Math.log10(Math.max(e, 1e-5)) + 0) / -4.5) * h;
    ctx.fillStyle = pal.ink2; ctx.font = '11px "Atkinson Hyperlegible Next", sans-serif'; ctx.textAlign = 'center';
    for (const v of [10, 100, 1000, 10000]) { ctx.fillText(String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' '), lx(v), y0 + h + 14); }
    ctx.textAlign = 'right'; for (const e of [1, 0.1, 0.01, 0.001, 0.0001]) ctx.fillText(String(e).replace('.', ','), x0 - 4, ly(e) + 4);
    ctx.strokeStyle = pal.aqua; ctx.setLineDash([5, 4]); ctx.lineWidth = 2; ctx.beginPath();
    const c0 = mode === 'pi' ? 1.64 : 0.43; // ≈ standard deviation of one draw
    for (let k = 0; k <= 40; k++) { const v = 10 ** (1 + (3.4 * k) / 40); const e = c0 / Math.sqrt(v); if (k) ctx.lineTo(lx(v), ly(e)); else ctx.moveTo(lx(v), ly(e)); }
    ctx.stroke(); ctx.setLineDash([]);
    for (const [N, e] of errs.current) { if (N >= 10) { ctx.fillStyle = pal.orange; ctx.beginPath(); ctx.arc(lx(N), ly(e), 2.5, 0, Math.PI * 2); ctx.fill(); } }
    ctx.textAlign = 'left'; ctx.fillStyle = pal.ink2; ctx.fillText('erreur |estimation − vraie valeur| selon N (log-log) ; pointillés : σ/√N', x0, y0 - 8);
  }, [n, pal, mode]);
  const N = pts.current.length, I = pts.current.filter((p) => p.in).length;
  const est = N ? (mode === 'pi' ? (4 * I) / N : I / N) : 0;
  return (
    <div className="lab-grid">
      <Stage height={460} overlay={<>N = {N} points</>}>
        <canvas ref={canvas} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Méthode de Monte-Carlo" />
      </Stage>
      <Controls>
        <Seg label="Ce qu'on estime" value={mode} options={[['pi', 'π (quart de disque)'], ['integrale', '∫₀¹ e^(−x²) dx']]} onChange={setMode} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn primary onClick={() => setRunning((x) => !x)}>{running ? 'Pause' : 'Reprendre'}</Btn>
          <Btn onClick={() => add(1000)}>+ 1 000</Btn>
          <Btn onClick={reset}>Recommencer</Btn>
        </div>
        <Readout>
          estimation : <b>{fr(est, 4)}</b><br />
          vraie valeur : <b>{fr(truth, 4)}</b><br />
          erreur : <b>{fr(Math.abs(est - truth), 4)}</b>
        </Readout>
        <p className="small muted" style={{ margin: 0 }}>Pour diviser l'erreur par 10, il faut 100 fois plus de points : la pente du nuage orange est −1/2 en échelle log-log.</p>
      </Controls>
    </div>
  );
}
