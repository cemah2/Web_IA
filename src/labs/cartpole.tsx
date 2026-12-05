import { useEffect, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Scene } from './three-common';
import { Btn, Controls, Legend, Readout, Seg, Slider, Stage, fr, rng, useCanvas, usePalette } from './ui';
import { useChallenge } from './challenge';
import { Plot } from './plot';

// CartPole dynamics (Barto, Sutton and Anderson 1983, as in Gymnasium): state (x, ẋ, θ, θ̇), action push left or right.
const G = 9.8, MC = 1.0, MP = 0.1, L = 0.5, F = 10, DT = 0.02;
function stepPhys(s: number[], a: number) {
  const [x, xd, th, thd] = s;
  const force = a ? F : -F, c = Math.cos(th), si = Math.sin(th), tot = MC + MP;
  const tmp = (force + MP * L * thd * thd * si) / tot;
  const thacc = (G * si - c * tmp) / (L * (4 / 3 - (MP * c * c) / tot));
  const xacc = tmp - (MP * L * thacc * c) / tot;
  return [x + DT * xd, xd + DT * xacc, th + DT * thd, thd + DT * thacc];
}
const done = (s: number[]) => Math.abs(s[0]) > 2.4 || Math.abs(s[2]) > 0.2095;
const feats = (s: number[]) => [s[0] / 2.4, s[1] / 2, s[2] / 0.21, s[3] / 2, 1];

function Rig({ pal, mode, pRight, show, showT, keys, r, onManualEnd }: { pal: any; mode: string; pRight: (s: number[]) => number; show: React.MutableRefObject<number[]>; showT: React.MutableRefObject<number>; keys: React.MutableRefObject<{ left: boolean; right: boolean }>; r: React.MutableRefObject<{ u: () => number }>; onManualEnd: (t: number) => void }) {
  const cart = useRef<THREE.Group>(null), pole = useRef<THREE.Group>(null);
  const acc = useRef(0);
  useFrame((_, dt) => {
    acc.current += Math.min(dt, 0.05);
    while (acc.current >= DT) {
      acc.current -= DT;
      let a: number;
      if (mode === 'manual') a = keys.current.right ? 1 : keys.current.left ? 0 : (r.current.u() < 0.5 ? 1 : 0);
      else a = pRight(show.current) > 0.5 ? 1 : 0;
      show.current = stepPhys(show.current, a); showT.current++;
      if (done(show.current) || showT.current > 1500) { if (mode === 'manual') onManualEnd(showT.current); show.current = [0, 0, (r.current.u() - 0.5) * 0.1, 0]; showT.current = 0; }
    }
    if (cart.current) cart.current.position.x = show.current[0];
    if (pole.current) pole.current.rotation.z = -show.current[2];
  });
  return (
    <group>
      <mesh position={[0, -0.13, 0]}><boxGeometry args={[4.8, 0.04, 0.6]} /><meshStandardMaterial color={pal.rule2} /></mesh>
      {[-2.4, 2.4].map((x) => <mesh key={x} position={[x, 0.1, 0]}><boxGeometry args={[0.04, 0.5, 0.6]} /><meshStandardMaterial color={pal.margin} /></mesh>)}
      <group ref={cart}>
        <mesh><boxGeometry args={[0.5, 0.25, 0.35]} /><meshStandardMaterial color={pal.blue} /></mesh>
        <group ref={pole} position={[0, 0.12, 0]}>
          <mesh position={[0, 0.5, 0]}><cylinderGeometry args={[0.03, 0.03, 1, 12]} /><meshStandardMaterial color={pal.orange} /></mesh>
          <mesh position={[0, 1, 0]}><sphereGeometry args={[0.06, 12, 10]} /><meshStandardMaterial color={pal.orange} /></mesh>
        </group>
      </group>
    </group>
  );
}

/** CartPole learned live by REINFORCE: a linear softmax policy, the policy-gradient theorem, a baseline. */
export default function CartPole() {
  const pal = usePalette();
  const [mode, setMode] = useState<'train' | 'manual'>('train');
  const [lr, setLr] = useState(0.1);
  const [training, setTraining] = useState(true);
  const [returns, setReturns] = useState<number[]>([]);
  const theta = useRef<number[]>([0, 0, 0, 0, 0]);
  const r = useRef(rng(4));
  const show = useRef<number[]>([0, 0, 0.05, 0]);
  const showT = useRef(0);
  const keys = useRef({ left: false, right: false });
  const [manualT, setManualT] = useState(0);
  const pRight = (s: number[]) => { const z = feats(s).reduce((t, f, i) => t + f * theta.current[i], 0); return 1 / (1 + Math.exp(-z)); };
  const reset = () => { theta.current = [0, 0, 0, 0, 0]; setReturns([]); };
  useChallenge('manuel', mode === 'manual' && manualT >= 500);
  // training loop: a few episodes per animation frame
  useEffect(() => {
    if (!training || mode !== 'train') return;
    let raf = 0;
    const loop = () => {
      const rets: number[] = [];
      for (let ep = 0; ep < 2; ep++) {
        let s = [0, 0, 0, 0].map(() => (r.current.u() - 0.5) * 0.1);
        const traj: { f: number[]; a: number; p: number }[] = [];
        for (let t = 0; t < 500 && !done(s); t++) {
          const p = pRight(s), a = r.current.u() < p ? 1 : 0;
          traj.push({ f: feats(s), a, p });
          s = stepPhys(s, a);
        }
        const T = traj.length; rets.push(T);
        // REINFORCE: return-to-go Gₜ = T − t, normalised over the episode (a baseline that reduces the variance)
        const R = traj.map((_, t) => T - t), mR = R.reduce((a, b) => a + b, 0) / Math.max(1, T);
        const sR = Math.sqrt(R.reduce((a, b) => a + (b - mR) ** 2, 0) / Math.max(1, T)) + 1e-8;
        const grad = [0, 0, 0, 0, 0];
        traj.forEach((st, t) => { const A = (R[t] - mR) / sR; const d = st.a - st.p; st.f.forEach((f, i) => (grad[i] += d * f * A)); });
        theta.current = theta.current.map((w, i) => w + (lr * grad[i]) / Math.sqrt(Math.max(1, T)));
      }
      setReturns((R) => [...R, ...rets].slice(-1500));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [training, mode, lr]);
  // keyboard for manual mode
  useEffect(() => {
    const d = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') { keys.current.left = true; e.preventDefault(); } if (e.key === 'ArrowRight') { keys.current.right = true; e.preventDefault(); } };
    const u = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft') keys.current.left = false; if (e.key === 'ArrowRight') keys.current.right = false; };
    window.addEventListener('keydown', d); window.addEventListener('keyup', u);
    return () => { window.removeEventListener('keydown', d); window.removeEventListener('keyup', u); };
  }, []);
  const avg = (k: number) => { const s = returns.slice(-k); return s.length ? s.reduce((a, b) => a + b, 0) / s.length : 0; };
  const chart = useCanvas((ctx, W, H) => {
    const n = returns.length;
    const pl = new Plot(ctx, W, H, pal, [0, Math.max(50, n)], [0, 520], [40, 10, 10, 24]);
    pl.clear(pal.paper); pl.axes({ xlabel: 'épisode', ylabel: 'durée (pas)', dx: 0, dy: 0 });
    if (n) {
      ctx.fillStyle = pal.blue; ctx.globalAlpha = 0.35; returns.forEach((v, i) => ctx.fillRect(pl.X(i), pl.Y(v), 1.5, 1.5)); ctx.globalAlpha = 1;
      const sm = returns.map((_, i) => { const s = returns.slice(Math.max(0, i - 30), i + 1); return s.reduce((a, b) => a + b, 0) / s.length; });
      pl.line(returns.map((_, i) => i), sm, pal.orange, 2.5);
    }
  }, [pal, returns]);
  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.8rem' }}>
        <Stage height={340} overlay={mode === 'manual' ? 'Flèches ← → du clavier pour pousser le chariot' : 'La politique apprise, jouée en continu'}>
          <Scene pal={pal} camera={[0, 0.9, 4.6]} target={[0, 0.4, 0]} zUp={false} controls={false}><Rig pal={pal} mode={mode} pRight={pRight} show={show} showT={showT} keys={keys} r={r} onManualEnd={setManualT} /></Scene>
        </Stage>
        <div className="lab-stage" style={{ height: 170, minHeight: 0, background: 'var(--paper)' }}>
          <canvas ref={chart} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Durée des épisodes pendant l'apprentissage" />
        </div>
        <Legend items={[[pal.blue, 'durée de chaque épisode'], [pal.orange, 'moyenne glissante']]} />
      </div>
      <Controls>
        <Seg label="Mode" value={mode} options={[['train', 'Apprentissage (REINFORCE)'], ['manual', 'Je pilote']]} onChange={(v) => { setMode(v); show.current = [0, 0, 0.05, 0]; showT.current = 0; }} />
        {mode === 'train' && <>
          <div style={{ display: 'flex', gap: 6 }}><Btn primary onClick={() => setTraining((t) => !t)}>{training ? 'Pause' : 'Reprendre'}</Btn><Btn onClick={reset}>Repartir de zéro</Btn></div>
          <Slider label="Learning rate" value={lr} min={0.01} max={0.4} step={0.01} onChange={setLr} format={(v) => fr(v, 3)} />
          <Readout>
            épisodes : <b>{returns.length}</b><br />
            durée moyenne (50 derniers) : <b>{fr(avg(50), 0)}</b> pas sur 500<br />
            θ = ({theta.current.map((w) => fr(w, 2)).join(' ; ')})
          </Readout>
        </>}
        {mode === 'manual' && <Readout>dernière tentative : <b>{manualT}</b> pas ({fr(manualT * DT, 1)} s)<br />sans touche, l'action est tirée au hasard</Readout>}
        <p className="small muted" style={{ margin: 0 }}>La politique pousse à droite avec la probabilité σ(θ · s). REINFORCE augmente la log-probabilité des actions suivies de longues survies : ∇J = 𝔼[Σ ∇log π(aₜ | sₜ) (Gₜ − b)].</p>
      </Controls>
    </div>
  );
}
