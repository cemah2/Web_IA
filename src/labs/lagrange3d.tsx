import { useMemo, useState } from 'react';
import * as THREE from 'three';
import { Line } from '@react-three/drei';
import { Scene, Arrow, seq } from './three-common';
import { Controls, Readout, Seg, Slider, Stage, fr, usePalette } from './ui';

type C = 'cercle' | 'droite' | 'ellipse';
/** Optimise f on a constraint curve g = 0: at the optimum, ∇f is parallel to ∇g (multiplier λ). */
export default function Lagrange3D() {
  const pal = usePalette();
  const [cons, setCons] = useState<C>('cercle');
  const [t, setT] = useState(0.8);
  const [cx, setCx] = useState(0.6);
  const [cy, setCy] = useState(-0.3);
  const f = (x: number, y: number) => -((x - cx) ** 2) - 2 * (y - cy) ** 2 + 0.5 * x * y + 3; // concave paraboloid with tilt
  const grad = (x: number, y: number) => [-2 * (x - cx) + 0.5 * y, -4 * (y - cy) + 0.5 * x];
  const curve = (s: number): [number, number] => (cons === 'cercle' ? [1.5 * Math.cos(s), 1.5 * Math.sin(s)] : cons === 'ellipse' ? [2 * Math.cos(s), 0.9 * Math.sin(s)] : [-2.2 + (4.4 * (s / (2 * Math.PI))), 1 - 0.6 * (-2.2 + (4.4 * (s / (2 * Math.PI))))]);
  const gGrad = (x: number, y: number) => (cons === 'cercle' ? [2 * x, 2 * y] : cons === 'ellipse' ? [x / 2, (2 * y) / 0.81] : [0.6, 1]);
  const H = 0.35;
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(5, 5, 70, 70);
    const pos = g.attributes.position, cols: number[] = [];
    let mn = Infinity, mx = -Infinity; const zs: number[] = [];
    for (let i = 0; i < pos.count; i++) { const z = f(pos.getX(i), pos.getY(i)); zs.push(z); mn = Math.min(mn, z); mx = Math.max(mx, z); }
    zs.forEach((z, i) => { pos.setZ(i, z * H); const c = seq((z - mn) / (mx - mn)); cols.push(c.r, c.g, c.b); });
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    g.computeVertexNormals();
    return g;
  }, [cx, cy]);
  const samples = Array.from({ length: 721 }, (_, i) => (i / 720) * 2 * Math.PI);
  const pts = samples.map((s) => curve(s));
  let bi = 0; pts.forEach((p, i) => { if (f(...p) > f(...pts[bi])) bi = i; });
  const best = pts[bi];
  const cur = curve(t * 2 * Math.PI);
  const gf = grad(...cur), gg = gGrad(...cur);
  const cosang = (gf[0] * gg[0] + gf[1] * gg[1]) / (Math.hypot(...gf) * Math.hypot(...gg) || 1);
  const gfb = grad(...best), ggb = gGrad(...best);
  const lam = (gfb[0] * ggb[0] + gfb[1] * ggb[1]) / (ggb[0] ** 2 + ggb[1] ** 2);
  const sc = 0.35;
  return (
    <div className="lab-grid">
      <Stage height={560} overlay={<>f(x, y) en surface ; la contrainte g(x, y) = 0 en orange</>} hint="Glisse pour tourner la vue">
        <Scene pal={pal} camera={[5, -6, 5.2]} target={[0, 0, 0.6]}>
          <mesh geometry={geo}><meshStandardMaterial vertexColors transparent opacity={0.75} side={THREE.DoubleSide} /></mesh>
          <Line points={pts.map(([x, y]) => [x, y, 0] as [number, number, number])} color={pal.orange} lineWidth={2} dashed dashSize={0.08} gapSize={0.05} />
          <Line points={pts.map(([x, y]) => [x, y, f(x, y) * H + 0.02] as [number, number, number])} color={pal.orange} lineWidth={4} />
          <mesh position={[best[0], best[1], f(...best) * H + 0.05]}><sphereGeometry args={[0.09, 16, 12]} /><meshBasicMaterial color={pal.margin} /></mesh>
          <mesh position={[cur[0], cur[1], f(...cur) * H + 0.05]}><sphereGeometry args={[0.08, 16, 12]} /><meshBasicMaterial color={pal.ink} /></mesh>
          <Arrow from={[cur[0], cur[1], 0.01]} to={[cur[0] + gf[0] * sc, cur[1] + gf[1] * sc, 0.01]} color={pal.blue} label="∇f" width={3} />
          <Arrow from={[cur[0], cur[1], 0.01]} to={[cur[0] + gg[0] * sc, cur[1] + gg[1] * sc, 0.01]} color={pal.aqua} label="∇g" width={3} />
        </Scene>
      </Stage>
      <Controls>
        <Seg label="Contrainte g = 0" value={cons} options={[['cercle', 'Cercle'], ['ellipse', 'Ellipse'], ['droite', 'Droite']]} onChange={setCons} />
        <Slider label="Position sur la contrainte" value={t} min={0} max={1} step={0.001} onChange={setT} />
        <Slider label="Sommet de f : x" value={cx} min={-2} max={2} onChange={setCx} />
        <Slider label="Sommet de f : y" value={cy} min={-2} max={2} onChange={setCy} />
        <Readout>
          au point noir : f = <b>{fr(f(...cur), 3)}</b><br />
          angle entre ∇f et ∇g : <b>{fr((Math.acos(Math.max(-1, Math.min(1, cosang))) * 180) / Math.PI, 1)}°</b><br />
          au maximum sur la contrainte (rouge) : f = <b>{fr(f(...best), 3)}</b>, ∇f = λ∇g avec λ ≈ <b>{fr(lam, 3)}</b>
        </Readout>
        <p className="small muted" style={{ margin: 0 }}>Déplace le point noir : là où f est maximale le long de la courbe, ∇f et ∇g sont alignés (angle 0° ou 180°).</p>
      </Controls>
    </div>
  );
}
