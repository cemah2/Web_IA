import { useEffect, useMemo, useRef, useState } from 'react';
import { Line } from '@react-three/drei';
import { Scene } from './three-common';
import { Btn, Controls, Legend, Readout, Seg, Slider, Stage, fr, rng, usePalette } from './ui';

type Shape = 'spirale' | 'lunes' | 'sourire' | 'ia' | 'anneaux' | 'damier';

function shapePoints(shape: Shape, n: number): { p: Float32Array; c: Float32Array } {
  const r = rng(5);
  const p = new Float32Array(n * 2), c = new Float32Array(n);
  const seg = (a: [number, number], b: [number, number], t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  for (let i = 0; i < n; i++) {
    let x = 0, y = 0, col = i / n;
    const u = r.u();
    if (shape === 'spirale') { const t = 1.2 + 3.4 * Math.PI * Math.sqrt(u); x = (t * Math.cos(t)) / 9; y = (t * Math.sin(t)) / 9; col = u; }
    else if (shape === 'lunes') {
      const k = i % 2, t = u * Math.PI;
      x = k ? 1 - Math.cos(t) - 0.5 : Math.cos(t) - 0.5; y = k ? 0.25 - Math.sin(t) : Math.sin(t) - 0.25;
      x *= 1.25; y *= 1.25; col = k * 0.5 + u * 0.5;
    } else if (shape === 'sourire') {
      const k = Math.floor(u * 4), v = r.u();
      if (k === 0) { const a = v * 2 * Math.PI; x = 1.3 * Math.cos(a); y = 1.3 * Math.sin(a); }
      else if (k === 1) { const a = Math.PI * (1.15 + 0.7 * v); x = 0.8 * Math.cos(a); y = 0.8 * Math.sin(a) + 0.05; }
      else { const a = v * 2 * Math.PI; x = (k === 2 ? -0.45 : 0.45) + 0.13 * Math.cos(a); y = 0.42 + 0.13 * Math.sin(a); }
      col = k / 4 + v / 4;
    } else if (shape === 'ia') {
      const strokes: [[number, number], [number, number]][] = [
        [[-1.2, -1], [-1.2, 1]], [[-0.9, -1], [-0.9, -1]],
        [[-0.3, -1], [0.35, 1]], [[0.35, 1], [1.0, -1]], [[-0.05, -0.15], [0.75, -0.15]],
      ];
      const lens = strokes.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) + 1e-6);
      const tot = lens.reduce((s, l) => s + l, 0);
      let pick = u * tot, k = 0;
      while (pick > lens[k] && k < lens.length - 1) { pick -= lens[k]; k++; }
      [x, y] = seg(strokes[k][0], strokes[k][1], pick / lens[k]);
      x += 0.1;
      col = k / strokes.length + (pick / lens[k]) / strokes.length;
    } else if (shape === 'anneaux') {
      const k = i % 2, a = u * 2 * Math.PI; const R = k ? 1.35 : 0.6;
      x = R * Math.cos(a); y = R * Math.sin(a); col = k * 0.5 + u * 0.5;
    } else {
      let gx = 0, gy = 0;
      do { gx = Math.floor(r.u() * 4); gy = Math.floor(r.u() * 4); } while ((gx + gy) % 2);
      x = -1.4 + gx * 0.7 + r.u() * 0.7; y = -1.4 + gy * 0.7 + r.u() * 0.7; col = (gx * 4 + gy) / 16;
    }
    p[2 * i] = x + 0.015 * r.n(); p[2 * i + 1] = y + 0.015 * r.n(); c[i] = col;
  }
  return { p, c };
}

function schedule(T: number) {
  const s = 0.008, f = (t: number) => Math.cos(((t / T + s) / (1 + s)) * (Math.PI / 2)) ** 2;
  const abar = new Float64Array(T + 1), beta = new Float64Array(T + 1);
  for (let t = 0; t <= T; t++) abar[t] = f(t) / f(0);
  for (let t = 1; t <= T; t++) beta[t] = Math.min(0.999, 1 - abar[t] / abar[t - 1]);
  abar[T] = Math.max(abar[T], 1e-5);
  return { abar, beta };
}

function lerpColor(a: string, b: string, t: number) {
  const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
  const ch = (s: number) => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

export default function Diffusion() {
  const pal = usePalette();
  const [shape, setShape] = useState<Shape>('spirale');
  const [T, setT] = useState(100);
  const [mode, setMode] = useState<'ddpm' | 'ddim'>('ddpm');
  const [blur, setBlur] = useState(0.03);
  const [view, setView] = useState<'2d' | '3d'>('2d');
  const [t, setTnow] = useState(0);
  const [phase, setPhase] = useState<'data' | 'forward' | 'reverse' | 'done'>('data');
  const [traj, setTraj] = useState<[number, number, number][][]>([]);
  const M = 1400;
  const data = useMemo(() => shapePoints(shape, 700), [shape]);
  const sch = useMemo(() => schedule(T), [T]);
  const parts = useRef<{ x: Float32Array; x0: Float32Array; col: Float32Array }>({ x: new Float32Array(M * 2), x0: new Float32Array(M * 2), col: new Float32Array(M) });
  const r = useRef(rng(9));
  const canvas = useRef<HTMLCanvasElement>(null);
  const trajRec = useRef<[number, number, number][][]>([]);

  const placeOnData = () => {
    const P = parts.current, N = data.c.length;
    for (let i = 0; i < M; i++) { const k = i % N; P.x[2 * i] = data.p[2 * k]; P.x[2 * i + 1] = data.p[2 * k + 1]; P.x0[2 * i] = data.p[2 * k]; P.x0[2 * i + 1] = data.p[2 * k + 1]; P.col[i] = data.c[k]; }
  };
  useEffect(() => { placeOnData(); setPhase('data'); setTnow(0); setTraj([]); }, [shape]);

  // Posterior mean E[x0 | xt] for the data seen as a mixture of small gaussians (std = blur) around the points.
  const denoise = (xt: number, yt: number, ab: number): [number, number, number] => {
    const N = data.c.length, sa = Math.sqrt(ab), v = ab * blur * blur + (1 - ab);
    let best = -Infinity;
    const logw = new Float64Array(N);
    for (let k = 0; k < N; k++) {
      const dx = xt - sa * data.p[2 * k], dy = yt - sa * data.p[2 * k + 1];
      logw[k] = -(dx * dx + dy * dy) / (2 * v);
      if (logw[k] > best) best = logw[k];
    }
    let sw = 0, mx = 0, my = 0, mc = 0;
    const gain = (sa * blur * blur) / v;
    for (let k = 0; k < N; k++) {
      const wk = Math.exp(logw[k] - best);
      sw += wk;
      const dx = data.p[2 * k], dy = data.p[2 * k + 1];
      mx += wk * (dx + gain * (xt - sa * dx)); my += wk * (dy + gain * (yt - sa * dy)); mc += wk * data.c[k];
    }
    return [mx / sw, my / sw, mc / sw];
  };

  useEffect(() => {
    if (phase !== 'forward' && phase !== 'reverse') return;
    let raf = 0, alive = true;
    const P = parts.current;
    const loop = () => {
      if (!alive) return;
      setTnow((tt) => {
        if (phase === 'forward') {
          const nt = Math.min(T, tt + 1);
          const ab = sch.abar[nt], sa = Math.sqrt(ab), sn = Math.sqrt(1 - ab);
          for (let i = 0; i < M; i++) {
            // the same noise per particle across time gives a smooth path: x_t = √ᾱ x0 + √(1 − ᾱ) ε
            P.x[2 * i] = sa * P.x0[2 * i] + sn * noiseBank[2 * i];
            P.x[2 * i + 1] = sa * P.x0[2 * i + 1] + sn * noiseBank[2 * i + 1];
          }
          if (nt >= T) setPhase('done');
          return nt;
        }
        const cur = tt, nt = Math.max(0, cur - 1);
        const ab = sch.abar[cur], abp = sch.abar[nt], beta = sch.beta[cur], alpha = 1 - beta;
        const rec = trajRec.current;
        for (let i = 0; i < M; i++) {
          const xt = P.x[2 * i], yt = P.x[2 * i + 1];
          const [hx, hy, hc] = denoise(xt, yt, ab);
          const ex = (xt - Math.sqrt(ab) * hx) / Math.sqrt(1 - ab), ey = (yt - Math.sqrt(ab) * hy) / Math.sqrt(1 - ab);
          let nx: number, ny: number;
          if (mode === 'ddim' || nt === 0) {
            nx = Math.sqrt(abp) * hx + Math.sqrt(1 - abp) * ex; ny = Math.sqrt(abp) * hy + Math.sqrt(1 - abp) * ey;
            if (nt === 0) { nx = hx; ny = hy; }
          } else {
            const sigma = Math.sqrt(((1 - abp) / (1 - ab)) * beta);
            nx = (xt - (beta / Math.sqrt(1 - ab)) * ex) / Math.sqrt(alpha) + sigma * r.current.n();
            ny = (yt - (beta / Math.sqrt(1 - ab)) * ey) / Math.sqrt(alpha) + sigma * r.current.n();
          }
          P.x[2 * i] = nx; P.x[2 * i + 1] = ny; P.col[i] = hc;
          if (i < 260) rec[i].push([nx, ny, (nt / T) * 3]);
        }
        if (nt === 0) { setPhase('done'); setTraj(rec.map((x) => [...x])); }
        return nt;
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, [phase, mode, T, blur, data]);

  const noiseBank = useMemo(() => { const q = new Float32Array(M * 2); const g = rng(17); for (let i = 0; i < q.length; i++) q[i] = g.n(); return q; }, []);

  // draw 2D view continuously
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const c = canvas.current;
      if (c) {
        const rect = c.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
        if (c.width !== Math.round(rect.width * dpr)) { c.width = Math.round(rect.width * dpr); c.height = Math.round(rect.height * dpr); }
        const ctx = c.getContext('2d')!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const W = rect.width, H = rect.height, S = Math.min(W, H) / 7.2;
        ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = pal.rule; ctx.lineWidth = 1;
        for (let k = -3; k <= 3; k++) { ctx.beginPath(); ctx.moveTo(W / 2 + k * S, 0); ctx.lineTo(W / 2 + k * S, H); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, H / 2 + k * S); ctx.lineTo(W, H / 2 + k * S); ctx.stroke(); }
        // the data, faint
        ctx.fillStyle = pal.ink3; ctx.globalAlpha = 0.25;
        for (let k = 0; k < data.c.length; k++) { ctx.fillRect(W / 2 + data.p[2 * k] * S - 1, H / 2 - data.p[2 * k + 1] * S - 1, 2, 2); }
        ctx.globalAlpha = 0.9;
        const P = parts.current;
        for (let i = 0; i < M; i++) {
          ctx.fillStyle = lerpColor(pal.blue, pal.orange, Math.max(0, Math.min(1, P.col[i])));
          ctx.beginPath(); ctx.arc(W / 2 + P.x[2 * i] * S, H / 2 - P.x[2 * i + 1] * S, 2.1, 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      raf = requestAnimationFrame(draw);
    };
    if (view === '2d') raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [view, pal, data]);

  const forward = () => { placeOnData(); setTnow(0); setTraj([]); setPhase('forward'); };
  const generate = () => {
    const P = parts.current; const g = r.current;
    for (let i = 0; i < M; i++) { P.x[2 * i] = g.n(); P.x[2 * i + 1] = g.n(); P.col[i] = 0.5; }
    trajRec.current = Array.from({ length: 260 }, (_, i) => [[P.x[2 * i], P.x[2 * i + 1], 3] as [number, number, number]]);
    setTnow(T); setTraj([]); setPhase('reverse'); setView('2d');
  };
  const ab = sch.abar[Math.min(T, Math.max(0, t))];

  return (
    <div className="lab-grid">
      <Stage height={560} overlay={<>t = {t} sur {T} · ᾱ_t = {fr(ab, 3)} · {phase === 'forward' ? 'bruitage' : phase === 'reverse' ? 'débruitage' : phase === 'done' ? 'terminé' : 'données'}</>}
        hint={view === '3d' ? 'La hauteur est le temps : bruit en haut, données en bas' : undefined}>
        {view === '2d' ? (
          <canvas ref={canvas} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Particules de la diffusion" />
        ) : (
          <Scene pal={pal} camera={[3.6, -4.6, 4.2]} target={[0, 0, 1.4]}>
            {traj.map((tr, i) => <Line key={i} points={tr} color={i % 3 === 0 ? pal.orange : pal.blue} lineWidth={1} transparent opacity={0.5} />)}
            <mesh position={[0, 0, 0]}><planeGeometry args={[5, 5]} /><meshBasicMaterial color={pal.rule} transparent opacity={0.35} /></mesh>
          </Scene>
        )}
      </Stage>
      <Controls>
        <Seg label="Forme des données" value={shape} options={[['spirale', 'Spirale'], ['lunes', 'Lunes'], ['sourire', 'Sourire'], ['ia', 'IA'], ['anneaux', 'Anneaux'], ['damier', 'Damier']]} onChange={setShape} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn onClick={forward}>Bruiter les données</Btn>
          <Btn primary onClick={generate}>Générer depuis du bruit</Btn>
        </div>
        <Seg label="Échantillonneur" value={mode} options={[['ddpm', 'DDPM (stochastique)'], ['ddim', 'DDIM (déterministe)']]} onChange={setMode} />
        <Slider label="Nombre de pas T" value={T} min={10} max={200} step={5} onChange={(v) => { setT(Math.round(v)); setPhase('data'); placeOnData(); setTnow(0); }} format={(v) => String(v)} />
        <Slider label="Flou autour des points (généralisation)" value={blur} min={0} max={0.25} step={0.005} onChange={setBlur} format={(v) => fr(v, 3)} />
        <Seg label="Vue" value={view} options={[['2d', 'Particules'], ['3d', 'Trajectoires 3D']]} onChange={setView} />
        {view === '3d' && traj.length === 0 && <p className="small muted" style={{ margin: 0 }}>Lance « Générer » jusqu'au bout : les trajectoires de 260 particules apparaissent, le temps en hauteur.</p>}
        <Legend items={[[pal.blue, 'début de la forme'], [pal.orange, 'fin de la forme']]} />
        <Readout>
          signal : √ᾱ = <b>{fr(Math.sqrt(ab), 3)}</b>, bruit : √(1 − ᾱ) = <b>{fr(Math.sqrt(1 - ab), 3)}</b><br />
          La couleur d'une particule est celle du point que le débruiteur prédit pour elle.
        </Readout>
      </Controls>
    </div>
  );
}
