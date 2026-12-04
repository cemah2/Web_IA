import { useMemo, useState } from 'react';
import * as THREE from 'three';
import { Line } from '@react-three/drei';
import { Scene, Arrow, Axes } from './three-common';
import { Btn, Check, Controls, Readout, Seg, Slider, Stage, fr, useLoop, usePalette, useReducedMotion } from './ui';
import { I3, det, eigenvalues, eigenvector, lerpM, mv, rank, rotation, trace, type M3 } from './linalg';

const PRESETS: Record<string, [string, M3]> = {
  echelle: ['Échelle', [[2, 0, 0], [0, 1, 0], [0, 0, 0.5]]],
  cisaillement: ['Cisaillement', [[1, 1, 0], [0, 1, 0], [0, 0, 1]]],
  symetrique: ['Symétrique', [[2, 1, 0], [1, 2, 0], [0, 0, 0.6]]],
  rotation: ['Rotation', rotation(0, 0, (50 * Math.PI) / 180)],
  reflexion: ['Miroir', [[1, 0, 0], [0, -1, 0], [0, 0, 1]]],
  projection: ['Écrasement', [[1, 0, 1], [0, 1, 1], [0, 0, 0]]],
  quelconque: ['Quelconque', [[1.2, 0.5, -0.3], [-0.4, 0.9, 0.6], [0.3, -0.2, 1.4]]],
};

function toM4(A: M3) {
  return new THREE.Matrix4().set(A[0][0], A[0][1], A[0][2], 0, A[1][0], A[1][1], A[1][2], 0, A[2][0], A[2][1], A[2][2], 0, 0, 0, 0, 1);
}

function Lattice({ M, color, opacity }: { M: M3; color: string; opacity: number }) {
  const geo = useMemo(() => {
    const pts: number[] = [];
    const r = [-2, -1, 0, 1, 2];
    for (const a of r) for (const b of r) {
      pts.push(-2, a, b, 2, a, b, a, -2, b, a, 2, b, a, b, -2, a, b, 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  const m4 = useMemo(() => toM4(M), [M]);
  return (
    <lineSegments geometry={geo} matrixAutoUpdate={false} matrix={m4}>
      <lineBasicMaterial color={color} transparent opacity={opacity} />
    </lineSegments>
  );
}

export default function Matrice3D() {
  const pal = usePalette();
  const reduce = useReducedMotion();
  const [preset, setPreset] = useState('symetrique');
  const [A, setA] = useState<M3>(PRESETS.symetrique[1]);
  const [t, setT] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [showSphere, setShowSphere] = useState(false);
  const [showLattice, setShowLattice] = useState(true);
  const [showEig, setShowEig] = useState(true);

  useLoop(playing, (dt) => {
    setT((x) => {
      const n = x + dt * 0.4;
      if (n >= 1) { setPlaying(false); return 1; }
      return n;
    });
  });

  const M = useMemo(() => lerpM(I3(), A, t), [A, t]);
  const m4 = useMemo(() => toM4(M), [M]);
  const dM = det(M), dA = det(A);
  const eig = useMemo(() => eigenvalues(A), [A]);
  const vecs = useMemo(() => eig.filter((e) => Math.abs(e.im) < 1e-9).map((e) => ({ lam: e.re, v: eigenvector(A, e.re) })), [A, eig]);
  const cols = [mv(M, [1, 0, 0]), mv(M, [0, 1, 0]), mv(M, [0, 0, 1])];
  const colColors = [pal.blue, pal.aqua, pal.yellow];

  const pick = (k: string) => { setPreset(k); setA(PRESETS[k][1].map((r) => [...r])); setT(reduce ? 1 : 0); setPlaying(!reduce); };
  const setCell = (i: number, j: number, v: number) => { setPreset(''); setA((B) => B.map((r, a) => r.map((x, b) => (a === i && b === j ? v : x)))); };

  const eigText = eig.map((e) => (Math.abs(e.im) < 1e-9 ? fr(e.re) : `${fr(e.re)} ${e.im > 0 ? '+' : '−'} ${fr(Math.abs(e.im))}i`)).join(' ; ');

  return (
    <div className="lab-grid">
      <Stage height={560} overlay={<>M(t) = (1 − t)·I + t·A, t = {fr(t)}</>} hint="Glisse pour tourner, molette pour zoomer">
        <Scene pal={pal} camera={[5.4, -5.8, 4.4]}>
          <Axes pal={pal} size={2.6} />
          {showLattice && <Lattice M={M} color={pal.rule2} opacity={pal.dark ? 0.35 : 0.55} />}
          <group matrixAutoUpdate={false} matrix={m4}>
            <mesh position={[0.5, 0.5, 0.5]}>
              <boxGeometry args={[1, 1, 1]} />
              <meshStandardMaterial color={pal.blue} transparent opacity={0.22} side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
            <lineSegments position={[0.5, 0.5, 0.5]}>
              <edgesGeometry args={[new THREE.BoxGeometry(1, 1, 1)]} />
              <lineBasicMaterial color={pal.blue} />
            </lineSegments>
            {showSphere && (
              <mesh>
                <sphereGeometry args={[1, 36, 18]} />
                <meshBasicMaterial color={pal.violet} wireframe transparent opacity={0.35} />
              </mesh>
            )}
          </group>
          {cols.map((c, i) => <Arrow key={i} to={c} color={colColors[i]} width={3.5} label={`A e${i + 1}`} head={0.16} />)}
          {showEig && t > 0.98 && vecs.map(({ lam, v }, i) => v && (
            <group key={i}>
              <Line points={[[-v[0] * 3, -v[1] * 3, -v[2] * 3], [v[0] * 3, v[1] * 3, v[2] * 3]]} color={pal.orange} lineWidth={1.5} dashed dashSize={0.12} gapSize={0.08} />
              <Arrow to={[v[0] * lam, v[1] * lam, v[2] * lam]} color={pal.orange} width={4} head={0.18} label={`λ = ${fr(lam)}`} />
            </group>
          ))}
        </Scene>
      </Stage>
      <Controls>
        <h3>Matrice</h3>
        <div className="seg" role="group" aria-label="Exemples">
          {Object.entries(PRESETS).map(([k, [l]]) => <button key={k} aria-pressed={preset === k} onClick={() => pick(k)}>{l}</button>)}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }} aria-label="Coefficients de A">
          {A.map((r, i) => r.map((x, j) => (
            <input key={`${i}${j}`} type="number" step={0.1} value={Math.round(x * 100) / 100} aria-label={`a${i + 1}${j + 1}`}
              onChange={(e) => setCell(i, j, parseFloat(e.target.value) || 0)}
              style={{ font: 'inherit', width: '100%', padding: '.25rem .35rem', borderRadius: 4, border: `1px solid ${j === 0 ? pal.blue : j === 1 ? pal.aqua : pal.yellow}`, background: 'var(--paper)', color: 'var(--ink)' }} />
          )))}
        </div>
        <p className="small muted" style={{ margin: 0 }}>Chaque colonne est l'image d'un vecteur de base (bleu, vert d'eau, jaune).</p>
        <Slider label="t, de l'identité à A" value={t} min={0} max={1} onChange={(v) => { setPlaying(false); setT(v); }} />
        <div className="row" style={{ display: 'flex', gap: 6 }}>
          <Btn primary onClick={() => { setT(0); setPlaying(true); }}>Rejouer la transformation</Btn>
        </div>
        <Check label="Quadrillage de l'espace" checked={showLattice} onChange={setShowLattice} />
        <Check label="Sphère unité → ellipsoïde" checked={showSphere} onChange={setShowSphere} />
        <Check label="Vecteurs propres réels" checked={showEig} onChange={setShowEig} />
        <Readout>
          det M(t) = <b>{fr(dM)}</b><br />
          det A = <b>{fr(dA)}</b> {Math.abs(dA) < 1e-9 ? '(écrase l\'espace)' : dA < 0 ? '(retourne l\'orientation)' : ''}<br />
          trace A = <b>{fr(trace(A))}</b>, rang = <b>{rank(A)}</b><br />
          valeurs propres : <b>{eigText}</b>
        </Readout>
      </Controls>
    </div>
  );
}
