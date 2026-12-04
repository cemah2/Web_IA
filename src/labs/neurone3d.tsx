import { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Line } from '@react-three/drei';
import { Scene, FloorGrid } from './three-common';
import { Btn, Controls, Readout, Seg, Slider, Stage, fr, rng, useLoop, usePalette } from './ui';

/** One neuron, a = σ(w₁x₁ + w₂x₂ + b), drawn as a surface over the plane; logistic regression trains it. */
export default function Neurone3D() {
  const pal = usePalette();
  const [w1, setW1] = useState(1.2);
  const [w2, setW2] = useState(-0.6);
  const [b, setB] = useState(0.2);
  const [act, setAct] = useState<'sigmoide' | 'tanh' | 'relu' | 'seuil'>('sigmoide');
  const [training, setTraining] = useState(false);
  const [lr, setLr] = useState(0.5);
  const lossHist = useRef<number[]>([]);
  const data = useMemo(() => {
    const r = rng(6), out: { x: number; y: number; c: number }[] = [];
    for (let i = 0; i < 80; i++) { const c = i % 2; out.push({ x: (c ? 0.9 : -0.9) + r.n() * 0.7, y: (c ? -0.6 : 0.7) + r.n() * 0.7, c }); }
    return out;
  }, []);
  const f = (z: number) => (act === 'sigmoide' ? 1 / (1 + Math.exp(-z)) : act === 'tanh' ? (Math.tanh(z) + 1) / 2 : act === 'relu' ? Math.min(2, Math.max(0, z)) / 2 : z > 0 ? 1 : 0);
  const H = 2;
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(5, 5, 80, 80);
    const pos = g.attributes.position, cols: number[] = [];
    const lo = new THREE.Color(pal.blue), hi = new THREE.Color(pal.orange), mid = new THREE.Color(pal.dark ? '#2a3466' : '#eef2f8');
    for (let i = 0; i < pos.count; i++) {
      const v = f(w1 * pos.getX(i) + w2 * pos.getY(i) + b);
      pos.setZ(i, v * H);
      const c = v < 0.5 ? lo.clone().lerp(mid, v * 2) : mid.clone().lerp(hi, (v - 0.5) * 2); cols.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.computeVertexNormals();
    return g;
  }, [w1, w2, b, act, pal]);
  useLoop(training, () => {
    // gradient of the mean binary cross-entropy for the sigmoid neuron
    let g1 = 0, g2 = 0, gb = 0, L = 0;
    for (const p of data) { const a = 1 / (1 + Math.exp(-(w1 * p.x + w2 * p.y + b))); const e = a - p.c; g1 += e * p.x; g2 += e * p.y; gb += e; L += -(p.c * Math.log(a + 1e-12) + (1 - p.c) * Math.log(1 - a + 1e-12)); }
    const n = data.length;
    lossHist.current.push(L / n);
    setW1((w) => w - (lr * g1) / n); setW2((w) => w - (lr * g2) / n); setB((v) => v - (lr * gb) / n);
  });
  // decision line w1 x + w2 y + b = 0 on the floor
  const line: [number, number, number][] = [];
  if (Math.abs(w2) > 1e-6) { for (const x of [-2.5, 2.5]) line.push([x, -(w1 * x + b) / w2, 0.02]); } else if (Math.abs(w1) > 1e-6) { for (const y of [-2.5, 2.5]) line.push([-b / w1, y, 0.02]); }
  const acc = data.reduce((s, p) => s + (((w1 * p.x + w2 * p.y + b) > 0 ? 1 : 0) === p.c ? 1 : 0), 0) / data.length;
  const loss = lossHist.current[lossHist.current.length - 1];
  return (
    <div className="lab-grid">
      <Stage height={560} overlay={<>a = f(w₁x₁ + w₂x₂ + b), hauteur = sortie du neurone</>} hint="Glisse pour tourner la vue">
        <Scene pal={pal} camera={[5.4, -5.6, 4.4]} target={[0, 0, 0.6]}>
          <FloorGrid pal={pal} size={2.5} step={0.5} />
          <mesh geometry={geo}><meshStandardMaterial vertexColors transparent opacity={0.82} side={THREE.DoubleSide} /></mesh>
          {line.length === 2 && <Line points={line} color={pal.ink} lineWidth={3} />}
          {data.map((p, i) => (
            <mesh key={i} position={[p.x, p.y, p.c * H]}>
              {p.c ? <boxGeometry args={[0.1, 0.1, 0.1]} /> : <sphereGeometry args={[0.06, 10, 8]} />}
              <meshStandardMaterial color={p.c ? pal.orange : pal.blue} />
            </mesh>
          ))}
        </Scene>
      </Stage>
      <Controls>
        <Seg label="Activation" value={act} options={[['sigmoide', 'sigmoïde'], ['tanh', 'tanh'], ['relu', 'ReLU'], ['seuil', 'seuil']]} onChange={setAct} />
        <Slider label="w₁" value={w1} min={-6} max={6} onChange={setW1} />
        <Slider label="w₂" value={w2} min={-6} max={6} onChange={setW2} />
        <Slider label="b" value={b} min={-4} max={4} onChange={setB} />
        <Slider label="learning rate" value={lr} min={0.05} max={3} onChange={setLr} />
        <div style={{ display: 'flex', gap: 6 }}>
          <Btn primary onClick={() => { if (act !== 'sigmoide') setAct('sigmoide'); setTraining((t) => !t); }}>{training ? 'Pause' : 'Entraîner (régression logistique)'}</Btn>
          <Btn onClick={() => { setW1(0.1); setW2(0.1); setB(0); lossHist.current = []; }}>Remettre à zéro</Btn>
        </div>
        <Readout>
          précision : <b>{fr(acc * 100, 1)} %</b>{loss != null && <>, log-loss : <b>{fr(loss, 3)}</b></>}<br />
          ‖w‖ = <b>{fr(Math.hypot(w1, w2))}</b> : plus il est grand, plus la marche est raide<br />
          la droite noire est z = 0, la frontière de décision
        </Readout>
      </Controls>
    </div>
  );
}
