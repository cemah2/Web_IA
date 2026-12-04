import { useMemo, useState } from 'react';
import * as THREE from 'three';
import { Line } from '@react-three/drei';
import { Scene, FloorGrid } from './three-common';
import { Btn, Check, Controls, Legend, Readout, Seg, Slider, Stage, fr, rng, useLoop, usePalette } from './ui';

type DS = 'cercles' | 'xor' | 'lunes';
const LIFT: Record<DS, { phi: (x: number, y: number) => number; label: string; c: number; range: [number, number] }> = {
  cercles: { phi: (x, y) => x * x + y * y, label: 'z = x² + y²', c: 1.6, range: [0, 5] },
  xor: { phi: (x, y) => x * y, label: 'z = x · y', c: 0, range: [-3, 3] },
  lunes: { phi: (x, y) => y - 0.5 * Math.cos(1.6 * x), label: 'z = y − 0,5 cos(1,6 x)', c: 0, range: [-2, 2] },
};

function makeData(ds: DS, noise: number, seed = 3) {
  const r = rng(seed);
  const pts: { x: number; y: number; c: number }[] = [];
  for (let i = 0; i < 260; i++) {
    if (ds === 'cercles') {
      const c = i % 2, rad = c ? 0.7 : 1.85, a = r.u() * Math.PI * 2;
      pts.push({ x: rad * Math.cos(a) + noise * r.n(), y: rad * Math.sin(a) + noise * r.n(), c });
    } else if (ds === 'xor') {
      const x = (r.u() * 2 - 1) * 2, y = (r.u() * 2 - 1) * 2;
      pts.push({ x: x + noise * r.n() * 0.5, y: y + noise * r.n() * 0.5, c: x * y > 0 ? 1 : 0 });
    } else {
      const c = i % 2, t = r.u() * Math.PI;
      const x = c ? 1 - Math.cos(t) - 0.5 : Math.cos(t) - 0.5, y = c ? 0.5 - Math.sin(t) : Math.sin(t) - 0.5;
      pts.push({ x: x * 1.7 + noise * r.n(), y: y * 1.7 + noise * r.n(), c: c ? 0 : 1 });
    }
  }
  return pts;
}

export default function Noyau3D() {
  const pal = usePalette();
  const [ds, setDs] = useState<DS>('cercles');
  const [noise, setNoise] = useState(0.15);
  const [lift, setLift] = useState(0);
  const [c, setC] = useState(LIFT.cercles.c);
  const [showSurf, setShowSurf] = useState(true);
  const [playing, setPlaying] = useState(false);
  const data = useMemo(() => makeData(ds, noise), [ds, noise]);
  const L = LIFT[ds];
  const zs = ds === 'cercles' ? 0.55 : 0.8;
  useLoop(playing, (dt) => setLift((x) => { const n = x + dt * 0.5; if (n >= 1) { setPlaying(false); return 1; } return n; }));

  const acc = useMemo(() => {
    let ok = 0;
    for (const p of data) {
      const above = L.phi(p.x, p.y) > c;
      const pred = ds === 'cercles' ? (above ? 0 : 1) : above ? 1 : 0;
      if (pred === p.c) ok++;
    }
    return ok / data.length;
  }, [data, c, ds]);

  const surf = useMemo(() => {
    const g = new THREE.PlaneGeometry(5, 5, 50, 50);
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setZ(i, L.phi(pos.getX(i), pos.getY(i)) * zs);
    g.computeVertexNormals();
    return g;
  }, [ds]);

  const boundary = useMemo(() => {
    const out: [number, number, number][][] = [];
    if (ds === 'cercles') {
      if (c > 0) { const r = Math.sqrt(c); out.push(Array.from({ length: 121 }, (_, i) => [r * Math.cos((i / 120) * 2 * Math.PI), r * Math.sin((i / 120) * 2 * Math.PI), 0.01])); }
    } else if (ds === 'xor') {
      if (Math.abs(c) < 1e-3) { out.push([[-2.5, 0, 0.01], [2.5, 0, 0.01]], [[0, -2.5, 0.01], [0, 2.5, 0.01]]); }
      else for (const s of [1, -1]) {
        const seg: [number, number, number][] = [];
        for (let i = 0; i <= 100; i++) { const x = s * (0.02 + (2.5 * i) / 100); const y = c / x; if (Math.abs(y) <= 2.5) seg.push([x, y, 0.01]); }
        if (seg.length > 1) out.push(seg);
      }
    } else {
      out.push(Array.from({ length: 101 }, (_, i) => { const x = -2.5 + (5 * i) / 100; return [x, c + 0.5 * Math.cos(1.6 * x), 0.01] as [number, number, number]; }));
    }
    return out;
  }, [ds, c]);

  const colors = [pal.blue, pal.orange];
  return (
    <div className="lab-grid">
      <Stage height={560} overlay={<>Relèvement {L.label}, plan z = {fr(c)}</>} hint="Glisse pour tourner la vue">
        <Scene pal={pal} camera={[5.2, -5.4, 4.2]}>
          <FloorGrid pal={pal} size={2.5} step={0.5} />
          {data.map((p, i) => (
            <mesh key={i} position={[p.x, p.y, L.phi(p.x, p.y) * zs * lift]}>
              {p.c ? <boxGeometry args={[0.09, 0.09, 0.09]} /> : <sphereGeometry args={[0.055, 10, 8]} />}
              <meshStandardMaterial color={colors[p.c]} />
            </mesh>
          ))}
          {showSurf && lift > 0.05 && (
            <mesh geometry={surf} scale={[1, 1, lift]}>
              <meshBasicMaterial color={pal.violet} wireframe transparent opacity={0.13} />
            </mesh>
          )}
          {lift > 0.05 && (
            <mesh position={[0, 0, c * zs * lift]}>
              <planeGeometry args={[5, 5]} />
              <meshStandardMaterial color={pal.yellow} transparent opacity={0.28} side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
          )}
          {boundary.map((seg, i) => <Line key={i} points={seg} color={pal.yellow} lineWidth={3.5} />)}
        </Scene>
      </Stage>
      <Controls>
        <Seg label="Données" value={ds} options={[['cercles', 'Cercles'], ['xor', 'XOR'], ['lunes', 'Lunes']]} onChange={(v) => { setDs(v); setC(LIFT[v].c); setLift(0); }} />
        <Slider label="Bruit" value={noise} min={0} max={0.5} onChange={setNoise} />
        <Slider label="Soulever (0 = plan, 1 = relevé)" value={lift} min={0} max={1} onChange={(v) => { setPlaying(false); setLift(v); }} />
        <Btn primary onClick={() => { setLift(0); setPlaying(true); }}>Soulever les points</Btn>
        <Slider label="Hauteur du plan séparateur c" value={c} min={L.range[0]} max={L.range[1]} onChange={setC} />
        <Check label="Surface de relèvement" checked={showSurf} onChange={setShowSurf} />
        <Legend items={[[pal.blue, 'classe 0 (sphères)'], [pal.orange, 'classe 1 (cubes)'], [pal.yellow, 'frontière dans le plan']]} />
        <Readout>
          précision du plan z = c : <b>{fr(acc * 100, 1)} %</b><br />
          frontière dans le plan de départ : <b>{ds === 'cercles' ? `cercle de rayon ${c > 0 ? fr(Math.sqrt(c)) : '—'}` : ds === 'xor' ? 'hyperbole x·y = c' : 'courbe y = c + 0,5 cos(1,6 x)'}</b>
        </Readout>
      </Controls>
    </div>
  );
}
