import { useMemo, useState } from 'react';
import * as THREE from 'three';
import { Line } from '@react-three/drei';
import { Scene, Arrow, Axes } from './three-common';
import { Check, Controls, Readout, Slider, Stage, fr, usePalette } from './ui';
import { cross, dot, norm } from './linalg';

/** Least squares as a projection: ŷ = X(XᵀX)⁻¹Xᵀy is the point of the column plane of X closest to y. */
export default function Projection3D() {
  const pal = usePalette();
  const [y, setY] = useState<[number, number, number]>([1.2, 2.0, 2.4]);
  const [a2, setA2] = useState(0.4);
  const [showRes, setShowRes] = useState(true);
  const [showCoef, setShowCoef] = useState(true);
  const x1: [number, number, number] = [1, 0.2, 0.3];
  const x2: [number, number, number] = [a2, 1, -0.2];
  const res = useMemo(() => {
    const g11 = dot(x1, x1), g12 = dot(x1, x2), g22 = dot(x2, x2);
    const b1 = dot(x1, y), b2 = dot(x2, y);
    const d = g11 * g22 - g12 * g12;
    const w1 = (g22 * b1 - g12 * b2) / d, w2 = (g11 * b2 - g12 * b1) / d;
    const yh: [number, number, number] = [w1 * x1[0] + w2 * x2[0], w1 * x1[1] + w2 * x2[1], w1 * x1[2] + w2 * x2[2]];
    const r = [y[0] - yh[0], y[1] - yh[1], y[2] - yh[2]];
    return { w1, w2, yh, r, d };
  }, [y, a2]);
  const n = cross(x1, x2);
  const nn = norm(n);
  const planeQuat = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(n[0] / nn, n[1] / nn, n[2] / nn)), [a2]);
  const set = (i: number, v: number) => setY((q) => q.map((x, j) => (j === i ? v : x)) as [number, number, number]);
  return (
    <div className="lab-grid">
      <Stage height={560} overlay={<>Le plan est engendré par les colonnes x₁ et x₂ de X</>} hint="Glisse pour tourner la vue">
        <Scene pal={pal} camera={[4.6, -4.2, 3.6]} target={[0.6, 0.6, 0.8]}>
          <Axes pal={pal} size={2.8} />
          <mesh quaternion={planeQuat}>
            <planeGeometry args={[6, 6]} />
            <meshStandardMaterial color={pal.blue} transparent opacity={0.14} side={THREE.DoubleSide} depthWrite={false} />
          </mesh>
          <Arrow to={x1} color={pal.blue} label="x₁" width={3} />
          <Arrow to={x2} color={pal.blue} label="x₂" width={3} />
          <Arrow to={y} color={pal.orange} label="y" width={4} head={0.16} />
          <Arrow to={res.yh} color={pal.aqua} label="ŷ = Xw" width={4} head={0.16} />
          {showRes && <Line points={[res.yh, y]} color={pal.margin} lineWidth={2.5} dashed dashSize={0.08} gapSize={0.05} />}
          {showCoef && <>
            <Line points={[[0, 0, 0], [res.w1 * x1[0], res.w1 * x1[1], res.w1 * x1[2]], res.yh]} color={pal.ink3} lineWidth={1.2} dashed dashSize={0.06} gapSize={0.05} />
          </>}
        </Scene>
      </Stage>
      <Controls>
        <h3>Le vecteur y des cibles</h3>
        {['y₁', 'y₂', 'y₃'].map((l, i) => <Slider key={i} label={l} value={y[i]} min={-2.5} max={3} onChange={(v) => set(i, v)} />)}
        <h3>Les colonnes de X</h3>
        <Slider label="première coordonnée de x₂" value={a2} min={-1.5} max={1.5} onChange={setA2} />
        <Check label="Résidu r = y − ŷ (en rouge)" checked={showRes} onChange={setShowRes} />
        <Check label="ŷ = w₁x₁ + w₂x₂ (chemin en pointillés)" checked={showCoef} onChange={setShowCoef} />
        <Readout>
          w = (XᵀX)⁻¹Xᵀy = (<b>{fr(res.w1)}</b> ; <b>{fr(res.w2)}</b>)<br />
          ‖r‖² = <b>{fr(res.r[0] ** 2 + res.r[1] ** 2 + res.r[2] ** 2, 3)}</b><br />
          r · x₁ = <b>{fr(dot(res.r, x1), 4)}</b>, r · x₂ = <b>{fr(dot(res.r, x2), 4)}</b><br />
          <span className="muted">(nuls : le résidu est orthogonal au plan)</span><br />
          det XᵀX = <b>{fr(res.d, 3)}</b>
        </Readout>
      </Controls>
    </div>
  );
}
