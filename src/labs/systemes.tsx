import { useMemo, useState } from 'react';
import * as THREE from 'three';
import { Line } from '@react-three/drei';
import { Axes, Scene } from './three-common';
import { Controls, Legend, Readout, Seg, Slider, Stage, fr, useCanvas, usePalette } from './ui';
import { useChallenge } from './challenge';
import { Plot } from './plot';

type Row = [number, number, number, number];
const B = 4; // half-size of the box the planes are clipped to

const PRESETS3: Record<string, Row[]> = {
  'un seul point': [[1, 1, 1, 3], [1, -1, 2, 2], [2, 1, -1, 0]],
  'une droite': [[1, 1, 1, 3], [1, -1, 2, 2], [2, 0, 3, 5]],
  'aucun point (prisme)': [[1, 1, 1, 3], [1, -1, 2, 2], [2, 0, 3, 1]],
  'deux plans parallèles': [[1, 1, 1, 3], [1, 1, 1, -1], [1, -1, 0, 0]],
  'un plan (confondus)': [[1, 1, 1, 2], [2, 2, 2, 4], [-1, -1, -1, -2]],
};
const PRESETS2: Record<string, [Row, Row]> = {
  'un point': [[1, 1, 3, 0], [1, -1, 1, 0]],
  parallèles: [[1, 1, 3, 0], [2, 2, 2, 0]],
  confondues: [[1, 1, 3, 0], [2, 2, 6, 0]],
  'presque parallèles': [[1, 1, 3, 0], [1, 1.1, 3.5, 0]],
};

const det3 = (m: number[][]) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
function rank(m: number[][]): number {
  const a = m.map((r) => r.slice());
  let r = 0;
  for (let c = 0; c < a[0].length && r < a.length; c++) {
    let p = r; for (let i = r + 1; i < a.length; i++) if (Math.abs(a[i][c]) > Math.abs(a[p][c])) p = i;
    if (Math.abs(a[p][c]) < 1e-9) continue;
    [a[r], a[p]] = [a[p], a[r]];
    for (let i = 0; i < a.length; i++) if (i !== r) { const f = a[i][c] / a[r][c]; for (let k = c; k < a[0].length; k++) a[i][k] -= f * a[r][k]; }
    r++;
  }
  return r;
}
function solve3(rows: Row[]): [number, number, number] | null {
  const A = rows.map((r) => r.slice(0, 3)), d = det3(A);
  if (Math.abs(d) < 1e-9) return null;
  const col = (k: number) => A.map((r, i) => r.map((v, j) => (j === k ? rows[i][3] : v)));
  return [det3(col(0)) / d, det3(col(1)) / d, det3(col(2)) / d];
}

/** Polygon where the plane n·x = d cuts the cube [−B, B]³. */
function planePolygon(n: [number, number, number], d: number): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const c = [-B, B];
  const corners = c.flatMap((x) => c.flatMap((y) => c.map((z) => new THREE.Vector3(x, y, z))));
  const val = (p: THREE.Vector3) => n[0] * p.x + n[1] * p.y + n[2] * p.z - d;
  for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) {
    const a = corners[i], b = corners[j];
    const diff = (a.x !== b.x ? 1 : 0) + (a.y !== b.y ? 1 : 0) + (a.z !== b.z ? 1 : 0);
    if (diff !== 1) continue;
    const va = val(a), vb = val(b);
    if (va === 0) pts.push(a.clone());
    if ((va < 0 && vb > 0) || (va > 0 && vb < 0)) pts.push(a.clone().lerp(b, va / (va - vb)));
  }
  if (pts.length < 3) return [];
  const ctr = pts.reduce((s, p) => s.add(p), new THREE.Vector3()).multiplyScalar(1 / pts.length);
  const nn = new THREE.Vector3(...n).normalize();
  const u = new THREE.Vector3().crossVectors(nn, Math.abs(nn.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
  const v = new THREE.Vector3().crossVectors(nn, u);
  return pts.map((p) => ({ p, a: Math.atan2(p.clone().sub(ctr).dot(v), p.clone().sub(ctr).dot(u)) })).sort((x, y) => x.a - y.a).map((x) => x.p);
}
function Plane({ row, color, opacity }: { row: Row; color: string; opacity: number }) {
  const geo = useMemo(() => {
    const poly = planePolygon([row[0], row[1], row[2]], row[3]);
    if (poly.length < 3) return null;
    const pos: number[] = [];
    for (let i = 1; i < poly.length - 1; i++) pos.push(...poly[0].toArray(), ...poly[i].toArray(), ...poly[i + 1].toArray());
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return { g, edge: [...poly, poly[0]].map((p) => p.toArray() as [number, number, number]) };
  }, [row]);
  if (!geo) return null;
  return (
    <group>
      <mesh geometry={geo.g}><meshStandardMaterial color={color} transparent opacity={opacity} side={THREE.DoubleSide} depthWrite={false} /></mesh>
      <Line points={geo.edge} color={color} lineWidth={1.5} />
    </group>
  );
}
/** Segment of the line where two planes meet, clipped to the box. */
function meetLine(a: Row, b: Row): [number, number, number][] | null {
  const n1 = new THREE.Vector3(a[0], a[1], a[2]), n2 = new THREE.Vector3(b[0], b[1], b[2]);
  const dir = new THREE.Vector3().crossVectors(n1, n2);
  if (dir.lengthSq() < 1e-9) return null;
  // point: solve [n1; n2; dir] p = [d1; d2; 0]
  const p = solve3([[a[0], a[1], a[2], a[3]], [b[0], b[1], b[2], b[3]], [dir.x, dir.y, dir.z, 0]]);
  if (!p) return null;
  let t0 = -1e9, t1 = 1e9;
  const P = [p[0], p[1], p[2]], D = [dir.x, dir.y, dir.z];
  for (let k = 0; k < 3; k++) {
    if (Math.abs(D[k]) < 1e-12) { if (Math.abs(P[k]) > B) return null; continue; }
    let lo = (-B - P[k]) / D[k], hi = (B - P[k]) / D[k];
    if (lo > hi) [lo, hi] = [hi, lo];
    t0 = Math.max(t0, lo); t1 = Math.min(t1, hi);
  }
  if (t0 >= t1) return null;
  return [t0, t1].map((t) => [P[0] + t * D[0], P[1] + t * D[1], P[2] + t * D[2]] as [number, number, number]);
}

function ThreeD() {
  const pal = usePalette();
  const [rows, setRows] = useState<Row[]>(PRESETS3['un seul point']);
  const cols = [pal.blue, pal.orange, pal.aqua];
  const A = rows.map((r) => r.slice(0, 3));
  const rA = rank(A), rAb = rank(rows.map((r) => r.slice()));
  const sol = solve3(rows);
  const lines = [[0, 1], [0, 2], [1, 2]].map(([i, j]) => meetLine(rows[i], rows[j]));
  const crossOk = [[0, 1], [0, 2], [1, 2]].every(([i, j]) => { const a = rows[i], b = rows[j]; const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; return Math.hypot(...c) > 1e-9; });
  useChallenge('prisme', rA === 2 && rAb === 3 && crossOk);
  const verdict = rA === rAb ? (rA === 3 ? 'une seule solution : un point' : rA === 2 ? 'une infinité de solutions : une droite' : 'une infinité de solutions : un plan') : 'aucune solution';
  const set = (i: number, j: number, v: number) => setRows((rs) => rs.map((r, a) => (a === i ? (r.map((x, b) => (b === j ? v : x)) as Row) : r)));
  return (
    <div className="lab-grid">
      <Stage height={520} hint="Glisser pour tourner, molette pour zoomer">
        <Scene pal={pal} camera={[7.5, -8, 6]}>
          <Axes size={B} pal={pal} />
          {rows.map((r, i) => <Plane key={i} row={r} color={cols[i]} opacity={0.32} />)}
          {lines.map((l, k) => l && <Line key={k} points={l} color={pal.ink} lineWidth={2} transparent opacity={0.65} />)}
          {sol && sol.every((v) => Math.abs(v) <= B) && (
            <mesh position={sol}><sphereGeometry args={[0.14, 24, 16]} /><meshStandardMaterial color={pal.magenta} /></mesh>
          )}
          <lineSegments>
            <edgesGeometry args={[new THREE.BoxGeometry(2 * B, 2 * B, 2 * B)]} />
            <lineBasicMaterial color={pal.rule2} transparent opacity={0.6} />
          </lineSegments>
        </Scene>
      </Stage>
      <Controls>
        <div className="seg">{Object.keys(PRESETS3).map((k) => <button key={k} onClick={() => setRows(PRESETS3[k].map((r) => r.slice() as Row))}>{k}</button>)}</div>
        <div className="table-wrap" style={{ background: 'var(--paper)' }}>
          <table className="small"><tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((v, j) => (
                  <td key={j} style={{ padding: '.25rem .2rem', whiteSpace: 'nowrap' }}>
                    {j === 3 && <span style={{ marginRight: 4 }}>=</span>}
                    <input type="number" step={0.5} value={v} aria-label={`équation ${i + 1}, ${j === 3 ? 'second membre' : 'coefficient de ' + 'xyz'[j]}`}
                      onChange={(e) => set(i, j, parseFloat(e.target.value) || 0)}
                      style={{ width: '3.3rem', font: 'inherit', padding: '.15rem .25rem', border: `1px solid ${j < 3 ? cols[i] : 'var(--rule-2)'}`, borderRadius: 4, background: 'var(--paper)', color: 'var(--ink)' }} />
                    {j < 3 && <span style={{ marginLeft: 3 }}>{'xyz'[j]}</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody></table>
        </div>
        {rows.map((r, i) => (
          <Slider key={i} label={<span style={{ color: cols[i] }}>Décaler le plan {i + 1} (second membre)</span>} value={r[3]} min={-8} max={8} step={0.1} onChange={(v) => set(i, 3, Math.round(v * 10) / 10)} />
        ))}
        <Legend items={[[pal.ink, 'droites où deux plans se coupent'], [pal.magenta, 'la solution']]} />
        <Readout>
          det A = <b>{fr(det3(A), 2)}</b> ; rang de A = {rA}, rang de (A | b) = {rAb}<br />
          <b>{verdict}</b>
          {sol && <><br />(x, y, z) = ({fr(sol[0], 2)} ; {fr(sol[1], 2)} ; {fr(sol[2], 2)})</>}
        </Readout>
      </Controls>
    </div>
  );
}

const lin = (a: number, b: number, e: number) => `${fr(a, 1)} x ${b < 0 ? '−' : '+'} ${fr(Math.abs(b), 1)} y = ${fr(e, 1)}`;

function TwoD() {
  const pal = usePalette();
  const [r1, setR1] = useState<Row>(PRESETS2['un point'][0]);
  const [r2, setR2] = useState<Row>(PRESETS2['un point'][1]);
  // r = [a, b, e, unused]: a x + b y = e
  const [a, b, e] = r1, [c, d, f] = r2;
  const det = a * d - b * c;
  const sol = Math.abs(det) > 1e-9 ? [(e * d - b * f) / det, (a * f - e * c) / det] : null;
  useChallenge('loin', !!sol && (Math.abs(sol[0]) > 10 || Math.abs(sol[1]) > 10));
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const asp = (W - 60) / (H - 50);
    const pl = new Plot(ctx, W, H, pal, [-6 * asp, 6 * asp], [-6, 6], [36, 12, 12, 30]);
    pl.axes({ xlabel: 'x', ylabel: 'y' });
    pl.hline(0, pal.ink3, 1); pl.vline(0, pal.ink3, 1);
    const draw = (p: number, q: number, s: number, col: string) => {
      if (Math.abs(q) > 1e-9) pl.fn((x) => (s - p * x) / q, col, 3);
      else if (Math.abs(p) > 1e-9) pl.vline(s / p, col, 3);
    };
    draw(a, b, e, pal.blue);
    draw(c, d, f, pal.orange);
    if (sol) { pl.dot(sol[0], sol[1], pal.magenta, 7, '#fff'); pl.text(`(${fr(sol[0], 2)} ; ${fr(sol[1], 2)})`, sol[0] + 0.3, sol[1] + 0.5, pal.ink, 'left', 'bottom', 13, true); }
  }, [pal, r1, r2, sol?.[0], sol?.[1]]);
  const sl = (row: Row, set: (r: Row) => void, k: number, label: string) => (
    <Slider label={label} value={row[k]} min={-4} max={4} step={0.1} onChange={(v) => set(row.map((x, i) => (i === k ? Math.round(v * 10) / 10 : x)) as Row)} />
  );
  return (
    <div className="lab-grid">
      <Stage height={480}><canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Deux droites et leur point commun" /></Stage>
      <Controls>
        <div className="seg">{Object.keys(PRESETS2).map((k) => <button key={k} onClick={() => { setR1(PRESETS2[k][0].slice() as Row); setR2(PRESETS2[k][1].slice() as Row); }}>{k}</button>)}</div>
        <h3 style={{ color: pal.blue }}>{lin(a, b, e)}</h3>
        {sl(r1, setR1, 0, 'a')}{sl(r1, setR1, 1, 'b')}{sl(r1, setR1, 2, 'e')}
        <h3 style={{ color: pal.orange }}>{lin(c, d, f)}</h3>
        {sl(r2, setR2, 0, 'c')}{sl(r2, setR2, 1, 'd')}{sl(r2, setR2, 2, 'f')}
        <Readout>
          déterminant ad − bc = <b>{fr(det, 2)}</b><br />
          {sol ? <>une seule solution : x = <b>{fr(sol[0], 3)}</b>, y = <b>{fr(sol[1], 3)}</b>{Math.abs(det) < 0.3 && <><br />Déterminant presque nul : un petit changement de e ou f déplace beaucoup le point.</>}</>
            : Math.abs(a * f - e * c) < 1e-9 && Math.abs(b * f - e * d) < 1e-9 ? <b>droites confondues : une infinité de solutions</b> : <b>droites parallèles : aucune solution</b>}
        </Readout>
      </Controls>
    </div>
  );
}

/** Linear systems: two lines in the plane, three planes in space. */
export default function Systemes() {
  const [mode, setMode] = useState<'2d' | '3d'>('2d');
  return (
    <div style={{ display: 'grid', gap: '.8rem' }}>
      <Seg value={mode} onChange={setMode} options={[['2d', 'Deux inconnues : deux droites'], ['3d', 'Trois inconnues : trois plans (3D)']]} />
      {mode === '2d' ? <TwoD /> : <ThreeD />}
    </div>
  );
}
