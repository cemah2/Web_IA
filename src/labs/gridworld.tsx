import { useEffect, useRef, useState } from 'react';
import { Btn, Controls, Readout, Seg, Slider, Stage, fr, rng, useCanvas, usePalette, useGridKeys } from './ui';

type Cell = 'vide' | 'mur' | 'but' | 'piege';
const W = 8, H = 6;
const ACTIONS: [number, number, string][] = [[0, -1, '↑'], [1, 0, '→'], [0, 1, '↓'], [-1, 0, '←']];
const initGrid = (): Cell[] => {
  const g: Cell[] = Array(W * H).fill('vide');
  [[2, 1], [2, 2], [2, 3], [5, 3], [5, 4], [4, 1]].forEach(([x, y]) => (g[y * W + x] = 'mur'));
  g[0 * W + 7] = 'but'; g[2 * W + 6] = 'piege'; g[5 * W + 3] = 'piege';
  return g;
};

/** A grid world: value iteration with the Bellman equation, or Q-learning from experience; the policy appears as arrows. */
export default function Gridworld() {
  const pal = usePalette();
  const [grid, setGrid] = useState<Cell[]>(initGrid);
  const [gamma, setGamma] = useState(0.9);
  const [slip, setSlip] = useState(0.1);
  const [stepCost, setStepCost] = useState(-0.04);
  const [algo, setAlgo] = useState<'vi' | 'q'>('vi');
  const [brush, setBrush] = useState<Cell>('mur');
  const [iters, setIters] = useState(0);
  const [eps, setEps] = useState(0.2);
  const V = useRef<number[]>(Array(W * H).fill(0));
  const Q = useRef<number[][]>(Array.from({ length: W * H }, () => [0, 0, 0, 0]));
  const r = useRef(rng(3));
  const [running, setRunning] = useState(true);
  const agent = useRef(W * (H - 1));
  const reset = () => { V.current = Array(W * H).fill(0); Q.current = Array.from({ length: W * H }, () => [0, 0, 0, 0]); setIters(0); agent.current = W * (H - 1); };
  useEffect(reset, [grid, gamma, slip, stepCost, algo]);
  const reward = (s: number) => (grid[s] === 'but' ? 1 : grid[s] === 'piege' ? -1 : stepCost);
  const terminal = (s: number) => grid[s] === 'but' || grid[s] === 'piege';
  const move = (s: number, a: number) => { const x = s % W, y = Math.floor(s / W); const nx = x + ACTIONS[a][0], ny = y + ACTIONS[a][1]; if (nx < 0 || ny < 0 || nx >= W || ny >= H || grid[ny * W + nx] === 'mur') return s; return ny * W + nx; };
  const outcomes = (s: number, a: number) => [[a, 1 - slip], [(a + 1) % 4, slip / 2], [(a + 3) % 4, slip / 2]] as [number, number][];
  const sweep = () => {
    const nv = [...V.current];
    for (let s = 0; s < W * H; s++) {
      if (grid[s] === 'mur') continue;
      if (terminal(s)) { nv[s] = reward(s); continue; }
      nv[s] = Math.max(...ACTIONS.map((_, a) => outcomes(s, a).reduce((t, [b, p]) => { const s2 = move(s, b); return t + p * (stepCost + gamma * V.current[s2]); }, 0)));
    }
    V.current = nv; setIters((i) => i + 1);
  };
  const episodeSteps = (n: number) => {
    for (let k = 0; k < n; k++) {
      let s = agent.current;
      if (terminal(s) || grid[s] === 'mur') { do { s = Math.floor(r.current.u() * W * H); } while (grid[s] !== 'vide'); }
      const q = Q.current[s];
      const a = r.current.u() < eps ? Math.floor(r.current.u() * 4) : q.indexOf(Math.max(...q));
      const u = r.current.u(); const b = u < 1 - slip ? a : u < 1 - slip / 2 ? (a + 1) % 4 : (a + 3) % 4;
      const s2 = move(s, b);
      const rew = terminal(s2) ? reward(s2) : stepCost;
      const target = rew + (terminal(s2) ? 0 : gamma * Math.max(...Q.current[s2]));
      q[a] += 0.2 * (target - q[a]);
      agent.current = terminal(s2) ? Math.floor(r.current.u() * W * H) : s2;
    }
    setIters((i) => i + n);
  };
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => (algo === 'vi' ? sweep() : episodeSteps(400)), algo === 'vi' ? 350 : 40);
    return () => clearInterval(id);
  }, [running, algo, grid, gamma, slip, stepCost, eps]);
  const value = (s: number) => (algo === 'vi' ? V.current[s] : terminal(s) ? reward(s) : Math.max(...Q.current[s]));
  const best = (s: number) => {
    if (algo === 'q') { const q = Q.current[s]; return q.every((v) => v === 0) ? -1 : q.indexOf(Math.max(...q)); }
    const vals = ACTIONS.map((_, a) => outcomes(s, a).reduce((t, [b, p]) => t + p * V.current[move(s, b)], 0));
    const mx = Math.max(...vals);
    if (mx - Math.min(...vals) < 1e-9) return -1;
    return vals.indexOf(mx);
  };
  const keys = useGridKeys(H, W, (r, c) => setGrid((g) => g.map((v, i) => (i === r * W + c ? (v === brush ? 'vide' : brush) : v))));
  const ref = useCanvas((ctx, Wc, Hc) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, Wc, Hc);
    const c = Math.min((Wc - 20) / W, (Hc - 20) / H), ox = (Wc - c * W) / 2, oy = (Hc - c * H) / 2;
    for (let s = 0; s < W * H; s++) {
      const x = ox + (s % W) * c, y = oy + Math.floor(s / W) * c;
      const g = grid[s];
      if (g === 'mur') { ctx.fillStyle = pal.ink; ctx.fillRect(x, y, c, c); continue; }
      const v = Math.max(-1, Math.min(1, value(s)));
      ctx.fillStyle = v >= 0 ? `rgba(27,175,122,${v * 0.75})` : `rgba(227,73,72,${-v * 0.75})`;
      ctx.fillRect(x, y, c, c);
      ctx.strokeStyle = pal.rule2; ctx.strokeRect(x, y, c, c);
      ctx.fillStyle = pal.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      if (g === 'but') { ctx.font = `700 ${c * 0.3}px sans-serif`; ctx.fillText('+1', x + c / 2, y + c / 2); continue; }
      if (g === 'piege') { ctx.font = `700 ${c * 0.3}px sans-serif`; ctx.fillText('−1', x + c / 2, y + c / 2); continue; }
      const a = best(s);
      if (a >= 0) { ctx.font = `700 ${c * 0.38}px sans-serif`; ctx.fillText(ACTIONS[a][2], x + c / 2, y + c * 0.42); }
      ctx.font = `${c * 0.17}px "Atkinson Hyperlegible Next", sans-serif`; ctx.fillStyle = pal.ink2; ctx.fillText(fr(value(s), 2), x + c / 2, y + c * 0.8);
    }
    if (algo === 'q') { const s = agent.current, x = ox + (s % W) * c, y = oy + Math.floor(s / W) * c; ctx.fillStyle = pal.orange; ctx.beginPath(); ctx.arc(x + c / 2, y + c / 2, c * 0.14, 0, Math.PI * 2); ctx.fill(); }
    if (keys.cell) { const [r, q] = keys.cell; ctx.strokeStyle = pal.magenta; ctx.lineWidth = 3; ctx.strokeRect(ox + q * c + 2, oy + r * c + 2, c - 4, c - 4); ctx.lineWidth = 1; }
  }, [pal, grid, iters, algo, keys.cell?.[0], keys.cell?.[1]]);
  const click = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rc = e.currentTarget.getBoundingClientRect(), Wc = rc.width, Hc = rc.height;
    const c = Math.min((Wc - 20) / W, (Hc - 20) / H), ox = (Wc - c * W) / 2, oy = (Hc - c * H) / 2;
    const x = Math.floor((e.clientX - rc.left - ox) / c), y = Math.floor((e.clientY - rc.top - oy) / c);
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    setGrid((g) => g.map((v, i) => (i === y * W + x ? (v === brush ? 'vide' : brush) : v)));
  };
  return (
    <div className="lab-grid">
      <Stage height={480} overlay={<>{algo === 'vi' ? `${iters} balayages de Bellman` : `${iters} pas d'expérience`}</>} hint="Clique une case pour la modifier">
        <canvas ref={ref} onClick={click} {...keys.props} style={{ width: '100%', height: '100%', display: 'block', cursor: 'pointer' }} aria-label="Monde en grille, valeurs et politique. Au clavier : flèches pour choisir une case, Entrée pour la modifier." />
      </Stage>
      <Controls>
        <Seg label="Algorithme" value={algo} options={[['vi', 'Itération de la valeur'], ['q', 'Q-learning']]} onChange={setAlgo} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn primary onClick={() => setRunning((x) => !x)}>{running ? 'Pause' : 'Lancer'}</Btn>
          <Btn onClick={() => (algo === 'vi' ? sweep() : episodeSteps(400))}>{algo === 'vi' ? 'Un balayage' : '400 pas'}</Btn>
          <Btn onClick={reset}>Effacer</Btn>
        </div>
        <Slider label="Facteur d'actualisation γ" value={gamma} min={0.5} max={0.99} step={0.01} onChange={setGamma} />
        <Slider label="Glissade (action déviée)" value={slip} min={0} max={0.6} step={0.05} onChange={setSlip} format={(v) => `${Math.round(v * 100)} %`} />
        <Slider label="Récompense par pas" value={stepCost} min={-0.3} max={0.05} step={0.01} onChange={setStepCost} />
        {algo === 'q' && <Slider label="Exploration ε" value={eps} min={0} max={1} step={0.05} onChange={setEps} />}
        <Seg label="Le clic place…" value={brush} options={[['mur', 'un mur'], ['but', 'un but +1'], ['piege', 'un piège −1']]} onChange={setBrush} />
        <Btn onClick={() => setGrid(initGrid())}>Grille de départ</Btn>
        <Readout>V(s) = max<sub>a</sub> Σ<sub>s′</sub> P(s′ | s, a) [r + γ V(s′)]<br />{algo === 'q' ? 'Q(s, a) ← Q + α [r + γ max Q(s′, ·) − Q]' : 'chaque balayage applique l\'opérateur de Bellman'}</Readout>
      </Controls>
    </div>
  );
}
