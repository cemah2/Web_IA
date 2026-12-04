import { useMemo, useState } from 'react';
import * as THREE from 'three';
import { Line } from '@react-three/drei';
import { Scene, Arrow, Axes } from './three-common';
import { Btn, Check, Controls, Readout, Slider, Stage, fr, rng, useLoop, usePalette } from './ui';
import { mul, rotation, symEig, T, type M3 } from './linalg';

/** PCA in 3D: a cloud with hidden spreads and orientation, its principal axes, and the projection on the best plane. */
export default function ACP3D() {
  const pal = usePalette();
  const [s, setS] = useState([1.6, 0.8, 0.25]);
  const [angles, setAngles] = useState([0.5, -0.4, 0.7]);
  const [proj, setProj] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showPlane, setShowPlane] = useState(true);
  const [seed, setSeed] = useState(3);
  useLoop(playing, (dt) => setProj((p) => { const n = p + dt * 0.6; if (n >= 1) { setPlaying(false); return 1; } return n; }));

  const data = useMemo(() => {
    const r = rng(seed), R = rotation(angles[0], angles[1], angles[2]);
    const pts: number[][] = [];
    for (let i = 0; i < 400; i++) {
      const z = [r.n() * s[0], r.n() * s[1], r.n() * s[2]];
      pts.push([0, 1, 2].map((k) => R[k][0] * z[0] + R[k][1] * z[1] + R[k][2] * z[2]));
    }
    return pts;
  }, [s, angles, seed]);
  const pca = useMemo(() => {
    const n = data.length, m = [0, 0, 0];
    for (const p of data) for (let k = 0; k < 3; k++) m[k] += p[k] / n;
    const C: M3 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (const p of data) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += ((p[a] - m[a]) * (p[b] - m[b])) / (n - 1);
    const { values, vectors } = symEig(C);
    return { m, values, U: vectors };
  }, [data]);
  const u = [0, 1, 2].map((i) => [pca.U[0][i], pca.U[1][i], pca.U[2][i]]);
  const total = pca.values.reduce((a, b) => a + b, 0);
  const shown = data.map((p) => {
    const c = [p[0] - pca.m[0], p[1] - pca.m[1], p[2] - pca.m[2]];
    const z3 = c[0] * u[2][0] + c[1] * u[2][1] + c[2] * u[2][2];
    return [p[0] - proj * z3 * u[2][0], p[1] - proj * z3 * u[2][1], p[2] - proj * z3 * u[2][2]];
  });
  const normal = new THREE.Vector3(u[2][0], u[2][1], u[2][2]);
  const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
  const err = pca.values[2] * (data.length - 1) / data.length;
  return (
    <div className="lab-grid">
      <Stage height={560} overlay={<>400 points, axes principaux en couleur</>} hint="Glisse pour tourner : cherche l'angle où le nuage est le plus plat">
        <Scene pal={pal} camera={[4.5, -4.5, 3.2]}>
          <Axes pal={pal} size={2.8} />
          <points>
            <bufferGeometry><bufferAttribute attach="attributes-position" args={[new Float32Array(shown.flat()), 3]} /></bufferGeometry>
            <pointsMaterial color={pal.blue} size={0.06} />
          </points>
          {showPlane && (
            <mesh position={pca.m as any} quaternion={quat}>
              <planeGeometry args={[6, 6]} />
              <meshStandardMaterial color={pal.aqua} transparent opacity={0.16} side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
          )}
          {[pal.orange, pal.aqua, pal.margin].map((c, i) => (
            <Arrow key={i} from={pca.m as any} to={[pca.m[0] + u[i][0] * 2 * Math.sqrt(pca.values[i]), pca.m[1] + u[i][1] * 2 * Math.sqrt(pca.values[i]), pca.m[2] + u[i][2] * 2 * Math.sqrt(pca.values[i])]} color={c} width={4} label={`u${i + 1}`} />
          ))}
        </Scene>
      </Stage>
      <Controls>
        <h3>Le nuage (caché à l'ACP)</h3>
        {['écart-type 1', 'écart-type 2', 'écart-type 3'].map((l, i) => <Slider key={i} label={l} value={s[i]} min={0.05} max={2} onChange={(v) => setS((q) => q.map((x, j) => (j === i ? v : x)))} />)}
        {['rotation autour de x', 'rotation autour de y', 'rotation autour de z'].map((l, i) => <Slider key={i} label={l} value={angles[i]} min={-Math.PI} max={Math.PI} onChange={(v) => setAngles((q) => q.map((x, j) => (j === i ? v : x)))} />)}
        <Btn onClick={() => setSeed((x) => x + 1)}>Nouveau tirage</Btn>
        <h3>Réduire à 2 dimensions</h3>
        <Slider label="Projeter sur le plan (u₁, u₂)" value={proj} min={0} max={1} onChange={(v) => { setPlaying(false); setProj(v); }} />
        <Btn primary onClick={() => { setProj(0); setPlaying(true); }}>Écraser le nuage sur le plan</Btn>
        <Check label="Plan principal" checked={showPlane} onChange={setShowPlane} />
        <Readout>
          variances λ : <b>{pca.values.map((v) => fr(v)).join(' ; ')}</b><br />
          part gardée par u₁, u₂ : <b>{fr(((pca.values[0] + pca.values[1]) / total) * 100, 1)} %</b><br />
          erreur moyenne de reconstruction : <b>{fr(err, 3)}</b> (= λ₃)
        </Readout>
      </Controls>
    </div>
  );
}

export const _u = [mul, T];
