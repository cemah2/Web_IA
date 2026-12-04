import { useMemo, useState } from 'react';
import * as THREE from 'three';
import { Line } from '@react-three/drei';
import { Scene, Arrow, FloorGrid, seq } from './three-common';
import { Btn, Check, Controls, Readout, Slider, Stage, fr, rng, usePalette } from './ui';

/** A bivariate gaussian: its density surface, the ellipse of Σ, Cholesky sampling, and a conditional slice. */
export default function Gaussienne3D() {
  const pal = usePalette();
  const [sx, setSx] = useState(1.2);
  const [sy, setSy] = useState(0.7);
  const [rho, setRho] = useState(0.6);
  const [slice, setSlice] = useState(0.8);
  const [showSlice, setShowSlice] = useState(true);
  const [samples, setSamples] = useState<[number, number][]>([]);
  const S = [[sx * sx, rho * sx * sy], [rho * sx * sy, sy * sy]];
  const det = S[0][0] * S[1][1] - S[0][1] ** 2;
  const inv = [[S[1][1] / det, -S[0][1] / det], [-S[0][1] / det, S[0][0] / det]];
  const pdf = (x: number, y: number) => Math.exp(-0.5 * (inv[0][0] * x * x + 2 * inv[0][1] * x * y + inv[1][1] * y * y)) / (2 * Math.PI * Math.sqrt(det));
  const Z = 6; // vertical exaggeration
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(7, 7, 90, 90);
    const pos = g.attributes.position, cols: number[] = [];
    const peak = pdf(0, 0);
    for (let i = 0; i < pos.count; i++) {
      const v = pdf(pos.getX(i), pos.getY(i));
      pos.setZ(i, v * Z);
      const c = seq(v / peak); cols.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.computeVertexNormals();
    return g;
  }, [sx, sy, rho]);
  // eigen-decomposition of Σ (2 × 2)
  const tr = S[0][0] + S[1][1], disc = Math.sqrt(Math.max(0, (S[0][0] - S[1][1]) ** 2 / 4 + S[0][1] ** 2));
  const l1 = tr / 2 + disc, l2 = tr / 2 - disc;
  const v1 = Math.abs(S[0][1]) > 1e-9 ? [l1 - S[1][1], S[0][1]] : S[0][0] >= S[1][1] ? [1, 0] : [0, 1];
  const n1 = Math.hypot(v1[0], v1[1]);
  const e1 = [v1[0] / n1, v1[1] / n1], e2 = [-e1[1], e1[0]];
  const ellipse = (k: number) => Array.from({ length: 121 }, (_, i) => {
    const t = (i / 120) * Math.PI * 2;
    const a = k * Math.sqrt(l1) * Math.cos(t), b = k * Math.sqrt(l2) * Math.sin(t);
    return [a * e1[0] + b * e2[0], a * e1[1] + b * e2[1], 0.01] as [number, number, number];
  });
  // conditional p(y | x = slice): mean ρ σy/σx · a, variance σy²(1 − ρ²)
  const cm = (rho * sy / sx) * slice, cs = sy * Math.sqrt(1 - rho * rho);
  const sliceCurve = Array.from({ length: 121 }, (_, i) => { const yv = -3.5 + (7 * i) / 120; return [slice, yv, pdf(slice, yv) * Z + 0.01] as [number, number, number]; });
  const draw = (n: number) => {
    const r = rng(Math.floor(Math.random() * 1e6));
    const L = [[sx, 0], [rho * sy, sy * Math.sqrt(1 - rho * rho)]]; // Cholesky of Σ
    const out: [number, number][] = [];
    for (let i = 0; i < n; i++) { const z1 = r.n(), z2 = r.n(); out.push([L[0][0] * z1, L[1][0] * z1 + L[1][1] * z2]); }
    setSamples((s) => [...s, ...out].slice(-1500));
  };
  const emp = useMemo(() => {
    if (samples.length < 3) return null;
    const n = samples.length; let mx = 0, my = 0; for (const [a, b] of samples) { mx += a; my += b; } mx /= n; my /= n;
    let cxx = 0, cyy = 0, cxy = 0; for (const [a, b] of samples) { cxx += (a - mx) ** 2; cyy += (b - my) ** 2; cxy += (a - mx) * (b - my); }
    return { corr: cxy / Math.sqrt(cxx * cyy), n };
  }, [samples]);
  return (
    <div className="lab-grid">
      <Stage height={560} overlay={<>Densité de 𝒩(0, Σ), hauteur × {Z}</>} hint="Glisse pour tourner la vue">
        <Scene pal={pal} camera={[5.2, -6.2, 5]} target={[0, 0, 0.4]}>
          <FloorGrid pal={pal} size={3.5} step={0.5} />
          <mesh geometry={geo}><meshStandardMaterial vertexColors side={THREE.DoubleSide} transparent opacity={0.88} roughness={0.7} /></mesh>
          {[1, 2].map((k) => <Line key={k} points={ellipse(k)} color={pal.orange} lineWidth={k === 1 ? 3 : 1.5} dashed={k === 2} dashSize={0.1} gapSize={0.06} />)}
          <Arrow to={[e1[0] * Math.sqrt(l1), e1[1] * Math.sqrt(l1), 0.02]} color={pal.orange} label="√λ₁ u₁" width={3} />
          <Arrow to={[e2[0] * Math.sqrt(l2), e2[1] * Math.sqrt(l2), 0.02]} color={pal.yellow} label="√λ₂ u₂" width={3} />
          {showSlice && <>
            <Line points={sliceCurve} color={pal.margin} lineWidth={3.5} />
            <Line points={[[slice, -3.5, 0.01], [slice, 3.5, 0.01]]} color={pal.margin} lineWidth={1} dashed dashSize={0.1} gapSize={0.06} />
          </>}
          {samples.length > 0 && (
            <points>
              <bufferGeometry><bufferAttribute attach="attributes-position" args={[new Float32Array(samples.flatMap(([a, b]) => [a, b, 0.02])), 3]} /></bufferGeometry>
              <pointsMaterial color={pal.violet} size={0.05} />
            </points>
          )}
        </Scene>
      </Stage>
      <Controls>
        <Slider label="σx" value={sx} min={0.3} max={1.6} onChange={setSx} />
        <Slider label="σy" value={sy} min={0.3} max={1.6} onChange={setSy} />
        <Slider label="corrélation ρ" value={rho} min={-0.95} max={0.95} onChange={setRho} />
        <Check label="Coupe : la loi de y sachant x = a" checked={showSlice} onChange={setShowSlice} />
        {showSlice && <Slider label="a" value={slice} min={-3} max={3} onChange={setSlice} />}
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn primary onClick={() => draw(200)}>Tirer 200 points (Cholesky)</Btn>
          <Btn onClick={() => setSamples([])}>Effacer</Btn>
        </div>
        <Readout>
          Σ = [[{fr(S[0][0])} ; {fr(S[0][1])}] ; [{fr(S[1][0])} ; {fr(S[1][1])}]]<br />
          valeurs propres λ₁ = <b>{fr(l1)}</b>, λ₂ = <b>{fr(l2)}</b>, det Σ = <b>{fr(det, 3)}</b><br />
          y | x = a ~ 𝒩(<b>{fr(cm)}</b>, <b>{fr(cs)}</b>²) : la variance ne dépend pas de a<br />
          {emp && <>corrélation des {emp.n} tirages : <b>{fr(emp.corr)}</b></>}
        </Readout>
      </Controls>
    </div>
  );
}
