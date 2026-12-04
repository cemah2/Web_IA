import { useMemo, useState } from 'react';
import * as THREE from 'three';
import { Scene, Arrow, Axes } from './three-common';
import { Btn, Check, Controls, Readout, Slider, Stage, fr, useLoop, usePalette, useReducedMotion } from './ui';
import { axisAngle, det, mul, rodrigues, rotation, svd3, T, type M3 } from './linalg';

const PRESETS: Record<string, [string, M3]> = {
  quelconque: ['Quelconque', [[1.4, 0.6, 0.2], [-0.3, 1.0, 0.7], [0.5, -0.4, 0.6]]],
  rang2: ['Rang 2', [[1, 0.5, 1.5], [0.2, 1, 1.2], [0.6, -0.3, 0.3]]],
  allongee: ['Mal conditionnée', [[2.2, 1.9, 0], [1.9, 2.2, 0], [0, 0, 0.5]]],
  miroir: ['Avec miroir', [[0, 1.2, 0], [1.2, 0, 0], [0, 0, 0.7]]],
};

function toM4(A: M3) {
  return new THREE.Matrix4().set(A[0][0], A[0][1], A[0][2], 0, A[1][0], A[1][1], A[1][2], 0, A[2][0], A[2][1], A[2][2], 0, 0, 0, 0, 1);
}

function decompose(A: M3) {
  let { U, S, V } = svd3(A);
  const flipCol = (M: M3, j: number) => M.map((r) => r.map((x, c) => (c === j ? -x : x)));
  if (det(V) < 0) { V = flipCol(V, 2); U = flipCol(U, 2); }
  let s = [...S];
  if (det(U) < 0) { U = flipCol(U, 2); s[2] = -s[2]; }
  return { U, S: s, V };
}

export default function SVD3D() {
  const pal = usePalette();
  const reduce = useReducedMotion();
  const [preset, setPreset] = useState('quelconque');
  const base = useMemo(() => decompose(PRESETS[preset][1]), [preset]);
  const [sig, setSig] = useState<number[]>(() => decompose(PRESETS.quelconque[1]).S.map(Math.abs));
  const [s, setS] = useState(3);
  const [playing, setPlaying] = useState(false);
  const [showSphere, setShowSphere] = useState(true);

  useLoop(playing, (dt) => setS((x) => { const n = x + dt * 0.6; if (n >= 3) { setPlaying(false); return 3; } return n; }));

  const signs = base.S.map((x) => (x < 0 ? -1 : 1));
  const Sd = sig.map((x, i) => x * signs[i]);
  const Vt = T(base.V);
  const rv = axisAngle(Vt), ru = axisAngle(base.U);
  const s1 = Math.min(1, Math.max(0, s)), s2 = Math.min(1, Math.max(0, s - 1)), s3 = Math.min(1, Math.max(0, s - 2));
  const Mv = rodrigues(rv.axis, rv.angle * s1);
  const Ms: M3 = [[1 + (Sd[0] - 1) * s2, 0, 0], [0, 1 + (Sd[1] - 1) * s2, 0], [0, 0, 1 + (Sd[2] - 1) * s2]];
  const Mu = rodrigues(ru.axis, ru.angle * s3);
  const M = mul(Mu, mul(Ms, Mv));
  const A = mul(base.U, mul([[Sd[0], 0, 0], [0, Sd[1], 0], [0, 0, Sd[2]]], Vt));
  const m4 = useMemo(() => toM4(M), [M]);
  const vcols = [0, 1, 2].map((i) => [base.V[0][i], base.V[1][i], base.V[2][i]]);
  const img = vcols.map((v) => [0, 1, 2].map((r) => M[r][0] * v[0] + M[r][1] * v[1] + M[r][2] * v[2]) as [number, number, number]);
  const colors = [pal.orange, pal.blue, pal.aqua];
  const stage = s < 1 ? 'Vᵀ : tourner (la sphère ne change pas)' : s < 2 ? 'Σ : étirer le long des axes' : 'U : tourner à nouveau';
  const sorted = [...sig].sort((a, b) => b - a);
  const rk = sig.filter((x) => x > 1e-3).length;
  const pick = (k: string) => { setPreset(k); setSig(decompose(PRESETS[k][1]).S.map(Math.abs)); setS(reduce ? 3 : 0); setPlaying(!reduce); };

  return (
    <div className="lab-grid">
      <Stage height={560} overlay={<>Étape : {stage}</>} hint="Glisse pour tourner la vue">
        <Scene pal={pal} camera={[4.2, -4, 3.2]}>
          <Axes pal={pal} size={2.6} labels={['e₁', 'e₂', 'e₃']} />
          <group matrixAutoUpdate={false} matrix={m4}>
            {showSphere && (
              <>
                <mesh><sphereGeometry args={[1, 48, 24]} /><meshStandardMaterial color={pal.violet} transparent opacity={0.16} depthWrite={false} /></mesh>
                <mesh><sphereGeometry args={[1.001, 24, 12]} /><meshBasicMaterial color={pal.violet} wireframe transparent opacity={0.28} /></mesh>
              </>
            )}
          </group>
          {img.map((p, i) => <Arrow key={i} to={p} color={colors[i]} width={4} head={0.17} label={s < 0.02 ? `v${i + 1}` : s > 2.98 ? `σ${i + 1} u${i + 1}` : undefined} />)}
        </Scene>
      </Stage>
      <Controls>
        <h3>Matrice A</h3>
        <div className="seg">{Object.entries(PRESETS).map(([k, [l]]) => <button key={k} aria-pressed={preset === k} onClick={() => pick(k)}>{l}</button>)}</div>
        <Slider label="Étape de A = U Σ Vᵀ" value={s} min={0} max={3} onChange={(v) => { setPlaying(false); setS(v); }} format={(v) => (v < 1 ? 'Vᵀ' : v < 2 ? 'Σ' : 'U') + ` (${fr(v, 1)})`} />
        <Btn primary onClick={() => { setS(0); setPlaying(true); }}>Jouer les trois temps</Btn>
        <h3>Valeurs singulières</h3>
        {[0, 1, 2].map((i) => <Slider key={i} label={`σ${i + 1}`} value={sig[i]} min={0} max={3} onChange={(v) => setSig((q) => q.map((x, j) => (j === i ? v : x)))} />)}
        <Check label="Sphère unité" checked={showSphere} onChange={setShowSphere} />
        <Readout>
          A = U Σ Vᵀ =<br />
          {A.map((r, i) => <span key={i} style={{ display: 'block', fontFamily: 'ui-monospace, monospace', fontSize: '.85rem' }}>[{r.map((x) => fr(x).padStart(6, ' ')).join(' ')} ]</span>)}
          rang = <b>{rk}</b>, conditionnement σ₁/σ₃ = <b>{sorted[2] > 1e-3 ? fr(sorted[0] / sorted[2], 1) : '∞'}</b><br />
          |det A| = σ₁σ₂σ₃ = <b>{fr(sig[0] * sig[1] * sig[2])}</b>{signs[2] < 0 ? ' (un miroir dans Σ)' : ''}
        </Readout>
        <p className="small muted" style={{ margin: 0 }}>Les flèches suivent les vecteurs singuliers à droite v₁, v₂, v₃ ; à la fin, ils sont devenus σᵢ uᵢ.</p>
      </Controls>
    </div>
  );
}

export const _unused = rotation;
