import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { Line } from '@react-three/drei';
import { Html, Scene, hasWebGL, seq } from './three-common';
import { Btn, Check, Controls, Readout, Select, Slider, Stage, fr, rng, usePalette, type Palette } from './ui';

export type Surface = {
  name: string; f: (x: number, y: number) => number; dom: [number, number, number, number];
  h: (f: number) => number; start: [number, number]; lr: number; lrA: number; min?: [number, number];
};

export const SURFACES: Record<string, Surface> = {
  cuvette: { name: 'Cuvette allongée', f: (x, y) => 0.5 * x * x + 5 * y * y, dom: [-3, 3, -2, 2], h: (f) => Math.log1p(f) * 0.9, start: [-2.6, 1.4], lr: 0.17, lrA: 0.12, min: [0, 0] },
  rosenbrock: { name: 'Vallée de Rosenbrock', f: (x, y) => (1 - x) ** 2 + 8 * (y - x * x) ** 2, dom: [-2, 2, -1, 3], h: (f) => Math.log1p(f) * 0.62, start: [-1.6, 2.6], lr: 0.02, lrA: 0.08, min: [1, 1] },
  selle: { name: 'Selle et deux vallées', f: (x, y) => 0.5 * x * x - 0.8 * y * y + 0.12 * y ** 4 + 2, dom: [-3, 3, -3.2, 3.2], h: (f) => f * 0.55, start: [2.6, 0.02], lr: 0.08, lrA: 0.06 },
  bosses: { name: 'Bosses (minimums locaux)', f: (x, y) => 0.3 * (x * x + y * y) + 1.2 * (2 - Math.cos(2.6 * x) - Math.cos(2.6 * y)), dom: [-3, 3, -3, 3], h: (f) => f * 0.45, start: [-1.25, 2.55], lr: 0.05, lrA: 0.08, min: [0, 0] },
  himmelblau: { name: 'Himmelblau (quatre minimums)', f: (x, y) => ((x * x + y - 11) ** 2 + (x + y * y - 7) ** 2) / 40, dom: [-5, 5, -5, 5], h: (f) => Math.log1p(f) * 0.95, start: [0.2, -0.4], lr: 0.05, lrA: 0.12 },
};

type OptName = 'sgd' | 'momentum' | 'nesterov' | 'rmsprop' | 'adam';
export const OPTS: Record<OptName, { label: string; color: (p: Palette) => string }> = {
  sgd: { label: 'SGD', color: (p) => p.blue },
  momentum: { label: 'Momentum', color: (p) => p.orange },
  nesterov: { label: 'Nesterov', color: (p) => p.yellow },
  rmsprop: { label: 'RMSProp', color: (p) => p.violet },
  adam: { label: 'Adam', color: (p) => p.aqua },
};

type St = { w: [number, number]; m: [number, number]; v: [number, number]; t: number; trail: [number, number][]; out: boolean };
const SCALE = 4; // world half-size

export function world(s: Surface, x: number, y: number): [number, number, number] {
  const [x0, x1, y0, y1] = s.dom;
  const k = (2 * SCALE) / Math.max(x1 - x0, y1 - y0);
  return [(x - (x0 + x1) / 2) * k, (y - (y0 + y1) / 2) * k, s.h(s.f(x, y))];
}
function fromWorld(s: Surface, X: number, Y: number): [number, number] {
  const [x0, x1, y0, y1] = s.dom;
  const k = (2 * SCALE) / Math.max(x1 - x0, y1 - y0);
  return [X / k + (x0 + x1) / 2, Y / k + (y0 + y1) / 2];
}
const grad = (s: Surface, x: number, y: number): [number, number] => {
  const e = 1e-4;
  return [(s.f(x + e, y) - s.f(x - e, y)) / (2 * e), (s.f(x, y + e) - s.f(x, y - e)) / (2 * e)];
};

export function SurfaceMesh({ s, pal, onPick }: { s: Surface; pal: Palette; onPick?: (x: number, y: number) => void }) {
  const geo = useMemo(() => {
    const N = 120;
    const [x0, x1, y0, y1] = s.dom;
    const pos: number[] = [], col: number[] = [], idx: number[] = [];
    let hmin = Infinity, hmax = -Infinity;
    const hs: number[] = [];
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const x = x0 + ((x1 - x0) * i) / N, y = y0 + ((y1 - y0) * j) / N;
      const p = world(s, x, y);
      pos.push(...p); hs.push(p[2]);
      hmin = Math.min(hmin, p[2]); hmax = Math.max(hmax, p[2]);
    }
    for (const h of hs) { const c = seq((h - hmin) / (hmax - hmin || 1)); col.push(c.r, c.g, c.b); }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, [s]);
  const wire = useMemo(() => {
    const N = 24;
    const [x0, x1, y0, y1] = s.dom;
    const pts: number[] = [];
    for (let k = 0; k <= N; k++) {
      for (let i = 0; i < 80; i++) {
        const t0 = i / 80, t1 = (i + 1) / 80;
        const x = x0 + ((x1 - x0) * k) / N;
        pts.push(...world(s, x, y0 + (y1 - y0) * t0), ...world(s, x, y0 + (y1 - y0) * t1));
        const y = y0 + ((y1 - y0) * k) / N;
        pts.push(...world(s, x0 + (x1 - x0) * t0, y), ...world(s, x0 + (x1 - x0) * t1, y));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, [s]);
  return (
    <group>
      <mesh geometry={geo} onClick={(e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); onPick?.(...fromWorld(s, e.point.x, e.point.y)); }}>
        <meshStandardMaterial vertexColors roughness={0.75} metalness={0.05} side={THREE.DoubleSide} transparent opacity={0.94} />
      </mesh>
      <lineSegments geometry={wire} position={[0, 0, 0.004]}>
        <lineBasicMaterial color={pal.dark ? '#ffffff' : '#1b2340'} transparent opacity={pal.dark ? 0.1 : 0.12} />
      </lineSegments>
    </group>
  );
}

function step(name: OptName, st: St, s: Surface, p: { lr: number; lrA: number; beta: number; noise: number }, r: () => number) {
  if (st.out) return;
  let [x, y] = st.w;
  const g0 = (px: number, py: number): [number, number] => {
    const g = grad(s, px, py);
    return [g[0] + p.noise * r(), g[1] + p.noise * r()];
  };
  st.t += 1;
  if (name === 'sgd') { const g = g0(x, y); x -= p.lr * g[0]; y -= p.lr * g[1]; }
  else if (name === 'momentum') {
    const g = g0(x, y);
    st.m = [p.beta * st.m[0] + g[0], p.beta * st.m[1] + g[1]];
    x -= p.lr * st.m[0]; y -= p.lr * st.m[1];
  } else if (name === 'nesterov') {
    const g = g0(x - p.lr * p.beta * st.m[0], y - p.lr * p.beta * st.m[1]);
    st.m = [p.beta * st.m[0] + g[0], p.beta * st.m[1] + g[1]];
    x -= p.lr * st.m[0]; y -= p.lr * st.m[1];
  } else if (name === 'rmsprop') {
    const g = g0(x, y);
    st.v = [0.9 * st.v[0] + 0.1 * g[0] * g[0], 0.9 * st.v[1] + 0.1 * g[1] * g[1]];
    x -= (p.lrA * g[0]) / (Math.sqrt(st.v[0]) + 1e-8); y -= (p.lrA * g[1]) / (Math.sqrt(st.v[1]) + 1e-8);
  } else {
    const g = g0(x, y);
    const b1 = 0.9, b2 = 0.999;
    st.m = [b1 * st.m[0] + (1 - b1) * g[0], b1 * st.m[1] + (1 - b1) * g[1]];
    st.v = [b2 * st.v[0] + (1 - b2) * g[0] * g[0], b2 * st.v[1] + (1 - b2) * g[1] * g[1]];
    const mh = [st.m[0] / (1 - b1 ** st.t), st.m[1] / (1 - b1 ** st.t)];
    const vh = [st.v[0] / (1 - b2 ** st.t), st.v[1] / (1 - b2 ** st.t)];
    x -= (p.lrA * mh[0]) / (Math.sqrt(vh[0]) + 1e-8); y -= (p.lrA * mh[1]) / (Math.sqrt(vh[1]) + 1e-8);
  }
  const [x0, x1, y0, y1] = s.dom;
  const pad = 0.6 * Math.max(x1 - x0, y1 - y0);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < x0 - pad || x > x1 + pad || y < y0 - pad || y > y1 + pad) { st.out = true; return; }
  st.w = [x, y];
  st.trail.push([x, y]);
  if (st.trail.length > 600) st.trail.shift();
}

function Balls({ s, states, active, pal, params, running, speed, onTick, labels }: {
  s: Surface; states: React.MutableRefObject<Record<OptName, St>>; active: OptName[]; pal: Palette;
  params: { lr: number; lrA: number; beta: number; noise: number }; running: boolean; speed: number; onTick: () => void; labels: boolean;
}) {
  const [, force] = useState(0);
  const r = useMemo(() => rng(7).n, []);
  const acc = useRef(0);
  useFrame((_, dt) => {
    if (!running) return;
    acc.current += dt * 30 * speed;
    let n = 0;
    while (acc.current >= 1 && n < 50) { for (const o of active) step(o, states.current[o], s, params, r); acc.current -= 1; n++; }
    if (n) { force((k) => k + 1); onTick(); }
  });
  return (
    <group>
      {active.map((o) => {
        const st = states.current[o];
        const pts = st.trail.map(([x, y]) => { const p = world(s, x, y); return [p[0], p[1], p[2] + 0.03] as [number, number, number]; });
        const head = world(s, ...st.w);
        const c = OPTS[o].color(pal);
        return (
          <group key={o}>
            {pts.length > 1 && <Line points={pts} color={c} lineWidth={2.5} />}
            <mesh position={[head[0], head[1], head[2] + 0.09]}>
              <sphereGeometry args={[0.09, 20, 14]} />
              <meshStandardMaterial color={c} emissive={c} emissiveIntensity={0.35} />
            </mesh>
            {labels && <Html position={[head[0], head[1], head[2] + 0.2]} center zIndexRange={[10, 0]}><span className="lab-label" style={{ color: c }}>{st.out ? `${OPTS[o].label} diverge` : OPTS[o].label}</span></Html>}
          </group>
        );
      })}
    </group>
  );
}

const fresh = (w: [number, number]): St => ({ w: [...w] as [number, number], m: [0, 0], v: [0, 0], t: 0, trail: [[...w] as [number, number]], out: false });

export function useRace(surfaceKey: string) {
  const s = SURFACES[surfaceKey];
  const states = useRef<Record<OptName, St>>({} as any);
  const [start, setStart] = useState<[number, number]>(s.start);
  const reset = (w: [number, number]) => {
    const o = {} as Record<OptName, St>;
    (Object.keys(OPTS) as OptName[]).forEach((k) => (o[k] = fresh(w)));
    states.current = o;
  };
  if (!states.current.sgd) reset(start);
  useEffect(() => { setStart(s.start); reset(s.start); }, [surfaceKey]);
  return { s, states, start, setStart: (w: [number, number]) => { setStart(w); reset(w); }, reset: () => reset(start) };
}

/** Flat version of the hero for browsers without WebGL: a heat map of the surface and the same race. */
function OptimizerHero2D({ surf, setSurf }: { surf: string; setSurf: (k: string) => void }) {
  const pal = usePalette();
  const race = useRace(surf);
  const s = race.s;
  const canvas = useRef<HTMLCanvasElement>(null);
  const bg = useRef<{ key: string; img: HTMLCanvasElement } | null>(null);
  useEffect(() => {
    let raf = 0;
    const r = rng(3).n;
    const loop = () => {
      const c = canvas.current;
      if (c) {
        for (const o of ['sgd', 'momentum', 'adam'] as OptName[]) step(o, race.states.current[o], s, { lr: s.lr, lrA: s.lrA, beta: 0.9, noise: 0 }, r);
        const rect = c.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
        if (c.width !== Math.round(rect.width * dpr)) { c.width = Math.round(rect.width * dpr); c.height = Math.round(rect.height * dpr); }
        const ctx = c.getContext('2d')!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const W = rect.width, H = rect.height, [x0, x1, y0, y1] = s.dom;
        const S = Math.min(W, H) * 0.9, ox = (W - S) / 2, oy = (H - S) / 2;
        if (!bg.current || bg.current.key !== surf) {
          const N = 140, img = document.createElement('canvas'); img.width = N; img.height = N;
          const ictx = img.getContext('2d')!, data = ictx.createImageData(N, N);
          const hs: number[] = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) hs.push(s.h(s.f(x0 + ((x1 - x0) * i) / N, y1 - ((y1 - y0) * j) / N)));
          const mn = Math.min(...hs), mx = Math.max(...hs);
          hs.forEach((h, k) => { const col = seq((h - mn) / (mx - mn || 1)); data.data[4 * k] = col.r * 255; data.data[4 * k + 1] = col.g * 255; data.data[4 * k + 2] = col.b * 255; data.data[4 * k + 3] = 235; });
          ictx.putImageData(data, 0, 0); bg.current = { key: surf, img };
        }
        ctx.clearRect(0, 0, W, H);
        ctx.imageSmoothingEnabled = true; ctx.drawImage(bg.current.img, ox, oy, S, S);
        const X = (x: number) => ox + ((x - x0) / (x1 - x0)) * S, Y = (y: number) => oy + S - ((y - y0) / (y1 - y0)) * S;
        for (const o of ['sgd', 'momentum', 'adam'] as OptName[]) {
          const st = race.states.current[o], col = OPTS[o].color(pal);
          ctx.strokeStyle = col; ctx.lineWidth = 2.5; ctx.beginPath();
          st.trail.forEach(([x, y], i) => (i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y)))); ctx.stroke();
          const [hx, hy] = st.w; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(X(hx), Y(hy), 6, 0, Math.PI * 2); ctx.fill();
          ctx.font = '700 12px "Atkinson Hyperlegible Next", sans-serif'; ctx.fillText(OPTS[o].label, X(hx) + 8, Y(hy) - 8);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [surf, pal]);
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <canvas ref={canvas} style={{ width: '100%', height: '100%', display: 'block', cursor: 'crosshair' }} aria-label="Carte de la surface et trajectoires des optimiseurs"
        onClick={(e) => { const rc = e.currentTarget.getBoundingClientRect(); const S = Math.min(rc.width, rc.height) * 0.9, ox = (rc.width - S) / 2, oy = (rc.height - S) / 2; const [x0, x1, y0, y1] = s.dom; race.setStart([x0 + ((e.clientX - rc.left - ox) / S) * (x1 - x0), y1 - ((e.clientY - rc.top - oy) / S) * (y1 - y0)]); }} />
      <div className="hero-switch">
        {(['bosses', 'rosenbrock', 'himmelblau', 'selle'] as const).map((k) => <button key={k} aria-pressed={surf === k} onClick={() => setSurf(k)}>{SURFACES[k].name}</button>)}
      </div>
    </div>
  );
}

/** Light version used as the hero of the home page. */
export function OptimizerHero() {
  const [webgl] = useState(hasWebGL);
  const [surf2, setSurf2] = useState('bosses');
  if (!webgl) return <OptimizerHero2D surf={surf2} setSurf={setSurf2} />;
  return <OptimizerHero3D />;
}

function OptimizerHero3D() {
  const pal = usePalette();
  const [surf, setSurf] = useState('bosses');
  const race = useRace(surf);
  const [running, setRunning] = useState(true);
  const s = race.s;
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <Scene pal={pal} transparent zoom={false} camera={[8.2, -9.6, 8.4]} autoRotate>
        <SurfaceMesh s={s} pal={pal} onPick={(x, y) => { race.setStart([x, y]); setRunning(true); }} />
        <Balls s={s} states={race.states} active={['sgd', 'momentum', 'adam']} pal={pal} params={{ lr: s.lr, lrA: s.lrA, beta: 0.9, noise: 0 }} running={running} speed={0.7} onTick={() => {}} labels />
      </Scene>
      <div className="hero-switch">
        {(['bosses', 'rosenbrock', 'himmelblau', 'selle'] as const).map((k) => (
          <button key={k} aria-pressed={surf === k} onClick={() => { setSurf(k); setRunning(true); }}>{SURFACES[k].name}</button>
        ))}
      </div>
    </div>
  );
}

export default function Optimiseurs3D() {
  const pal = usePalette();
  const [surf, setSurf] = useState('cuvette');
  const race = useRace(surf);
  const s = race.s;
  const [lr, setLr] = useState(s.lr);
  const [lrA, setLrA] = useState(s.lrA);
  const [beta, setBeta] = useState(0.9);
  const [noise, setNoise] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [running, setRunning] = useState(true);
  const [active, setActive] = useState<Record<OptName, boolean>>({ sgd: true, momentum: true, nesterov: false, rmsprop: false, adam: true });
  const [, tick] = useState(0);
  useEffect(() => { setLr(s.lr); setLrA(s.lrA); setRunning(true); }, [surf]);
  const act = (Object.keys(OPTS) as OptName[]).filter((k) => active[k]);
  const last = useRef(0);
  const onTick = () => { const n = performance.now(); if (n - last.current > 150) { last.current = n; tick((k) => k + 1); } };
  return (
    <div className="lab-grid">
      <Stage height={580} overlay={<>Clique sur la surface pour lâcher les billes</>} hint="Glisse pour tourner, molette pour zoomer">
        <Scene pal={pal} camera={[5.8, -8.6, 8.2]} target={[0, 0, 0.9]}>
          <SurfaceMesh s={s} pal={pal} onPick={(x, y) => { race.setStart([x, y]); setRunning(true); }} />
          {s.min && <mesh position={world(s, ...s.min)}><sphereGeometry args={[0.06, 12, 8]} /><meshBasicMaterial color={pal.margin} /></mesh>}
          <Balls s={s} states={race.states} active={act} pal={pal} params={{ lr, lrA, beta, noise }} running={running} speed={speed} onTick={onTick} labels />
        </Scene>
      </Stage>
      <Controls>
        <Select label="Surface" value={surf} options={Object.entries(SURFACES).map(([k, v]) => [k, v.name])} onChange={setSurf} />
        <h3>Optimiseurs</h3>
        {(Object.keys(OPTS) as OptName[]).map((k) => (
          <Check key={k} label={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><i style={{ width: 12, height: 12, borderRadius: 6, background: OPTS[k].color(pal), display: 'inline-block' }} />{OPTS[k].label}</span>} checked={active[k]} onChange={(v) => setActive((a) => ({ ...a, [k]: v }))} />
        ))}
        <Slider label="η de SGD, Momentum, Nesterov" value={lr} min={0.001} max={Math.max(0.4, s.lr * 3)} step={0.001} onChange={setLr} format={(v) => fr(v, 3)} />
        <Slider label="η de RMSProp et Adam" value={lrA} min={0.005} max={0.5} step={0.005} onChange={setLrA} format={(v) => fr(v, 3)} />
        <Slider label="β du momentum" value={beta} min={0} max={0.99} step={0.01} onChange={setBeta} />
        <Slider label="Bruit du gradient (SGD stochastique)" value={noise} min={0} max={3} step={0.05} onChange={setNoise} />
        <Slider label="Vitesse" value={speed} min={0.1} max={4} step={0.1} onChange={setSpeed} format={(v) => `× ${fr(v, 1)}`} />
        <details className="kbd-alt">
          <summary>Choisir le départ au clavier</summary>
          <Slider label="départ x" value={race.start[0]} min={s.dom[0]} max={s.dom[1]} step={0.05} onChange={(v) => { race.setStart([v, race.start[1]]); setRunning(true); }} />
          <Slider label="départ y" value={race.start[1]} min={s.dom[2]} max={s.dom[3]} step={0.05} onChange={(v) => { race.setStart([race.start[0], v]); setRunning(true); }} />
        </details>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn primary onClick={() => setRunning((r) => !r)}>{running ? 'Pause' : 'Reprendre'}</Btn>
          <Btn onClick={() => { race.reset(); setRunning(true); }}>Recommencer</Btn>
        </div>
        <Readout>
          {act.map((k) => { const st = race.states.current[k]; return (
            <div key={k}><span style={{ color: OPTS[k].color(pal), fontWeight: 700 }}>{OPTS[k].label}</span> : {st.out ? 'diverge' : <>f = <b>{fr(s.f(...st.w), 3)}</b>, {st.t} pas</>}</div>
          ); })}
        </Readout>
      </Controls>
    </div>
  );
}
