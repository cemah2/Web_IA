import { useMemo, useState } from 'react';
import { Arrow, FrameCamera, Html, Scene, seq } from './three-common';
import { Check, Controls, Readout, Seg, Slider, Stage, fr, usePalette, type Palette } from './ui';
import { useChallenge } from './challenge';

type Shape = number[];
const prod = (s: Shape) => s.reduce((a, b) => a * b, 1);
/** Pad a shape on the left to three axes: (n,) → (1, 1, n). */
const as3 = (s: Shape): [number, number, number] => { const t = [1, 1, 1, ...s].slice(-3); return [t[0], t[1], t[2]]; };
const unravel = (k: number, s: Shape) => { const out: number[] = []; for (let a = s.length - 1; a >= 0; a--) { out.unshift(k % s[a]); k = Math.floor(k / s[a]); } return out; };
const fmt = (v: number) => (Number.isInteger(v) ? String(v) : fr(v, 1));
const SH = '(' ;
const shapeStr = (s: Shape) => SH + s.join(', ') + (s.length === 1 ? ',)' : ')');

/** A tensor drawn as cubes: last axis to the right, the one before downwards, the first one in depth. */
function Block({ shape, values, origin = [0, 0, 0], pal, lo, hi, highlight, ghost, opacity = 1, labels = true, title }: {
  shape: Shape; values: number[]; origin?: [number, number, number]; pal: Palette; lo: number; hi: number;
  highlight?: (k: number) => boolean; ghost?: (k: number) => boolean; opacity?: number; labels?: boolean; title?: string;
}) {
  const [n0, n1, n2] = as3(shape);
  const cells = values.map((v, k) => {
    const i2 = k % n2, i1 = Math.floor(k / n2) % n1, i0 = Math.floor(k / (n1 * n2));
    return { v, k, p: [origin[0] + i2 + i0 * 0.8, origin[1] + i0 * 1.5, origin[2] - i1 + i0 * 3.6] as [number, number, number] };
  });
  return (
    <group>
      {cells.map((c) => {
        const hl = highlight?.(c.k), gh = ghost?.(c.k);
        const col = seq((c.v - lo) / (hi - lo || 1));
        return (
          <group key={c.k} position={c.p}>
            <mesh>
              <boxGeometry args={[0.86, 0.86, 0.86]} />
              <meshStandardMaterial color={col} transparent opacity={gh ? 0.12 : hl === false ? 0.22 : opacity} depthWrite={!gh} />
            </mesh>
            {hl && <mesh><boxGeometry args={[0.98, 0.98, 0.98]} /><meshBasicMaterial color={pal.magenta} wireframe /></mesh>}
            {labels && !gh && (
              <Html position={[0, -0.45, 0]} center zIndexRange={[4, 0]}><span className="lab-label" style={{ fontSize: 12, padding: '0 3px' }}>{fmt(c.v)}</span></Html>
            )}
          </group>
        );
      })}
      {title && <Html position={[origin[0] + (n2 - 1) / 2 + (n0 - 1) * 0.8 - (n0 > 1 ? 1.6 : 0), origin[1] + (n0 - 1) * 1.5, origin[2] + (n0 - 1) * 3.6 + 1.1]} center zIndexRange={[5, 0]}><span className="lab-label">{title}</span></Html>}
    </group>
  );
}

type Mode = 'index' | 'reduce' | 'reshape' | 'broadcast';
const BASE: Shape = [2, 3, 4];
const T = Array.from({ length: 24 }, (_, k) => k);

function reduce(vals: number[], s: Shape, axis: number, op: string, keep: boolean): { shape: Shape; kept: Shape; values: number[] } {
  const out: Shape = s.map((n, a) => (a === axis ? 1 : n));
  const res: number[] = new Array(prod(out)).fill(op === 'max' ? -Infinity : 0);
  vals.forEach((v, k) => {
    const idx = unravel(k, s); idx[axis] = 0;
    let j = 0; for (let a = 0; a < s.length; a++) j = j * out[a] + idx[a];
    res[j] = op === 'max' ? Math.max(res[j], v) : res[j] + v;
  });
  const values = op === 'mean' ? res.map((v) => v / s[axis]) : res;
  return { shape: keep ? out : out.filter((_, a) => a !== axis), kept: out, values };
}

/** NumPy broadcasting of two shapes, or null when two lengths differ and neither is 1. */
function bshape(a: Shape, b: Shape): Shape | null {
  const n = Math.max(a.length, b.length), out: Shape = [];
  for (let i = 0; i < n; i++) {
    const x = a[a.length - n + i] ?? 1, y = b[b.length - n + i] ?? 1;
    if (x !== y && x !== 1 && y !== 1) return null;
    out.push(Math.max(x, y));
  }
  return out;
}
function bvalue(vals: number[], s: Shape, out: Shape, k: number) {
  const idx = unravel(k, out).slice(out.length - s.length);
  let f = 0; for (let a = 0; a < s.length; a++) f = f * s[a] + (s[a] === 1 ? 0 : idx[a]);
  return vals[f];
}
const B_OPTIONS: Record<string, Shape> = { row: [4], row2: [1, 4], col: [3], bad: [2, 4] };
function transpose(vals: number[], s: Shape, perm: number[]): { shape: Shape; values: number[] } {
  const ns = perm.map((a) => s[a]);
  const values = new Array(vals.length);
  for (let k = 0; k < vals.length; k++) {
    const idx = unravel(k, ns), src = new Array(s.length);
    perm.forEach((a, j) => (src[a] = idx[j]));
    let f = 0; for (let a = 0; a < s.length; a++) f = f * s[a] + src[a];
    values[k] = vals[f];
  }
  return { shape: ns, values };
}

/** Tensor axes: C-order indexing, reductions with and without keepdims, reshape against transpose, broadcasting. */
export default function Tenseurs() {
  const pal = usePalette();
  const [mode, setMode] = useState<Mode>('reduce');
  const [k, setK] = useState(17);
  const [axis, setAxis] = useState(0);
  const [op, setOp] = useState('sum');
  const [keep, setKeep] = useState(false);
  const [target, setTarget] = useState('r46');
  const [bsel, setBsel] = useState('row');
  const red = useMemo(() => reduce(T, BASE, axis, op, keep), [axis, op, keep]);
  const re = useMemo(() => {
    if (target.startsWith('r')) { const s = target === 'r46' ? [4, 6] : target === 'r64' ? [6, 4] : target === 'r38' ? [3, 8] : [24]; return { shape: s, values: T.slice() }; }
    const perm = target === 't021' ? [0, 2, 1] : target === 't210' ? [2, 1, 0] : [1, 0, 2];
    return transpose(T, BASE, perm);
  }, [target]);
  // broadcasting: A (3, 1) + B
  const A = [10, 20, 30], aShape: Shape = [3, 1];
  const bShape = B_OPTIONS[bsel];
  const Bv = Array.from({ length: prod(bShape) }, (_, q) => q + 1);
  const outShape = bshape(aShape, bShape);
  const bres = outShape ? Array.from({ length: prod(outShape) }, (_, q) => bvalue(A, aShape, outShape, q) + bvalue(Bv, bShape, outShape, q)) : [];
  const idx = unravel(k, BASE);
  useChallenge('keepdims', mode === 'reduce' && axis === 2 && keep && op === 'mean');
  const lo = 0, hi = mode === 'broadcast' ? 34 : mode === 'reduce' && op === 'sum' ? Math.max(23, ...red.values) : 23;
  // frame the blocks on screen: centre and size of what is drawn
  const frame = (sh: Shape, extraX = 0): { c: [number, number, number]; s: number } => {
    const [n0, n1, n2] = as3(sh);
    const w = n2 + (n0 - 1) * 0.8 + extraX, h = n1 + (n0 - 1) * 3.6;
    return { c: [(w - 1) / 2, (n0 - 1) * 0.75, -(n1 - 1) / 2 + (n0 - 1) * 1.8 + 0.3], s: Math.max(w, h * 1.35) + 1 };
  };
  const fr0 = mode === 'reshape' ? frame(re.shape) : mode === 'reduce' ? frame(BASE, 6) : mode === 'broadcast' ? { c: [1, 0, 0] as [number, number, number], s: 7 } : frame(BASE);
  const camera: [number, number, number] = [fr0.c[0] + fr0.s * 0.25, fr0.c[1] - fr0.s * 1.55, fr0.c[2] + fr0.s * 0.45];
  return (
    <div style={{ display: 'grid', gap: '.8rem' }}>
      <Seg value={mode} onChange={setMode} options={[['index', 'Indices et ordre C'], ['reduce', 'Réduire un axe'], ['reshape', 'Remodeler ou transposer'], ['broadcast', 'Diffusion']]} />
      <div className="lab-grid">
        <Stage height={520} hint="Glisser pour tourner">
          <Scene pal={pal} camera={camera} target={fr0.c} fov={38}>
            <FrameCamera position={camera} target={fr0.c} />
            {(() => {
              // axis arrows of the tensor on screen: columns (last axis), rows, layers (first axis of a 3-axis tensor)
              const sh = mode === 'reshape' ? re.shape : mode === 'broadcast' ? [] : BASE;
              const d = sh.length, [n0, n1, n2] = as3(sh.length ? sh : [1]);
              const o: [number, number, number] = [-0.8, -0.8, 0.8];
              const arr = [
                { on: d >= 1, to: [n2 + 0.2, -0.8, 0.8] as [number, number, number], label: `axe ${d - 1} (${sh[d - 1]})` },
                { on: d >= 2, to: [-0.8, -0.8, 0.8 - n1 - 0.2] as [number, number, number], label: `axe ${d - 2} (${sh[d - 2]})` },
                { on: d >= 3, to: [-0.8 + 0.8 * (n0 - 1) + 0.9, -0.8 + 1.5 * (n0 - 1) + 1.7, 0.8 + 3.6 * (n0 - 1) + 0.5] as [number, number, number], label: `axe ${d - 3} (${sh[d - 3]})` },
              ];
              return arr.map((a, j) => <Arrow key={j} from={o} to={a.to} color={pal.ink3} width={2} label={a.on ? a.label : ''} head={0.18} opacity={a.on ? 1 : 0} />);
            })()}
            {mode === 'index' && <Block shape={BASE} values={T} pal={pal} lo={lo} hi={hi} highlight={(q) => q === k} opacity={0.95} />}
            {mode === 'reduce' && <>
              <Block shape={BASE} values={T} pal={pal} lo={lo} hi={hi} opacity={0.8} labels />
              <Block shape={red.kept} values={red.values} pal={pal} lo={lo} hi={hi}
                origin={axis === 1 ? [6, 0, -1] : [6, 0, 0]} title={`résultat ${shapeStr(red.shape)}`} />
            </>}
            {mode === 'reshape' && <Block shape={re.shape} values={re.values} pal={pal} lo={lo} hi={hi} opacity={0.95} title={shapeStr(re.shape)} />}
            {mode === 'broadcast' && <>
              <Block shape={[3, 1]} values={A} pal={pal} lo={lo} hi={hi} origin={[-2.5, 0, 0]} title="A (3, 1)" />
              <Block shape={bShape} values={Bv} pal={pal} lo={lo} hi={hi} origin={[0, 0, 2.1 + (bShape.length === 2 ? bShape[0] - 1 : 0)]} title={`B ${shapeStr(bShape)}`} />
              {outShape && <Block shape={outShape} values={bres} pal={pal} lo={lo} hi={hi} origin={[0, 0, 0]} title={`A + B ${shapeStr(outShape)}`} />}
            </>}
          </Scene>
        </Stage>
        <Controls>
          {mode === 'index' && <>
            <Slider label="Position dans la mémoire k" value={k} min={0} max={23} step={1} onChange={(v) => setK(Math.round(v))} format={(v) => String(v)} />
            <Readout>
              Tableau de forme (2, 3, 4) : 24 nombres rangés à la suite.<br />
              k = {k} ↔ indices <b>({idx.join(', ')})</b><br />
              ({idx[0]} × 3 + {idx[1]}) × 4 + {idx[2]} = <b>{k}</b><br />
              En ordre C, le dernier indice varie le plus vite : k + 1 avance d'une case vers la droite.
            </Readout>
            <div className="bitrow" aria-label="Les 24 cases en mémoire">{T.map((q) => <button key={q} type="button" onClick={() => setK(q)} style={{ width: '1.6rem', height: '1.7rem', fontSize: 11, background: q === k ? 'var(--magenta)' : `color-mix(in srgb, var(--aqua) ${10 + q * 3}%, var(--paper))`, color: q === k ? '#fff' : undefined }}>{q}</button>)}</div>
          </>}
          {mode === 'reduce' && <>
            <Seg label="Axe réduit" value={String(axis)} onChange={(v) => setAxis(+v)} options={[['0', 'axis=0'], ['1', 'axis=1'], ['2', 'axis=2']]} />
            <Seg label="Opération" value={op} onChange={setOp} options={[['sum', 'sum'], ['mean', 'mean'], ['max', 'max']]} />
            <Check label="keepdims=True" checked={keep} onChange={setKeep} />
            <Readout>
              <code>T.{op}(axis={axis}{keep ? ', keepdims=True' : ''})</code><br />
              (2, 3, 4) → <b>{shapeStr(red.shape)}</b><br />
              L'axe {axis} (longueur {BASE[axis]}) {keep ? 'reste, avec la longueur 1 : le résultat se diffuse encore contre T, par exemple T − T.mean(axis, keepdims=True).' : 'disparaît : chaque case du résultat combine ' + BASE[axis] + ' nombres alignés le long de cet axe.'}
            </Readout>
          </>}
          {mode === 'reshape' && <>
            <Seg label="Remodeler (reshape)" value={target} onChange={setTarget} options={[['r46', '(4, 6)'], ['r64', '(6, 4)'], ['r38', '(3, 8)'], ['r24', '(24,)']]} />
            <Seg label="Transposer (permute)" value={target} onChange={setTarget} options={[['t021', '(0, 2, 1)'], ['t210', '(2, 1, 0)'], ['t102', '(1, 0, 2)']]} />
            <Readout>
              {target.startsWith('r') ? <>Remodeler garde les nombres <b>dans le même ordre</b> (0, 1, 2… en lisant ligne par ligne) et change seulement la forme.</> : <>Transposer <b>change l'ordre des axes</b> : lis le résultat ligne par ligne, les nombres ne se suivent plus. <code>reshape</code> ne ferait pas la même chose, même avec la même forme {shapeStr(re.shape)}.</>}
            </Readout>
          </>}
          {mode === 'broadcast' && <>
            <Seg label="Forme de B" value={bsel} onChange={setBsel} options={[['row', '(4,)'], ['row2', '(1, 4)'], ['col', '(3,)'], ['bad', '(2, 4)']]} />
            <div className="table-wrap"><table className="small"><tbody>
              <tr><td>A</td><td style={{ textAlign: 'right' }}>3</td><td>1</td></tr>
              <tr><td>B</td><td style={{ textAlign: 'right' }}>{bShape.length === 2 ? bShape[0] : ''}</td><td>{bShape[bShape.length - 1]}</td></tr>
              <tr><td><b>A + B</b></td><td style={{ textAlign: 'right' }}><b>{outShape ? outShape[0] : '✗'}</b></td><td><b>{outShape ? outShape[1] : 'erreur'}</b></td></tr>
            </tbody></table></div>
            <Readout>
              On aligne les formes <b>à droite</b>. Deux longueurs vont ensemble si elles sont égales ou si l'une vaut 1 : cet axe est alors recopié.<br />
              {bsel === 'row' || bsel === 'row2' ? 'A est recopiée sur 4 colonnes, B sur 3 lignes : chaque case vaut A[i] + B[j].'
                : bsel === 'col' ? 'Le piège : tu voulais peut-être ajouter B à la colonne A case par case, mais (3, 1) + (3,) donne un tableau (3, 3), sans aucune erreur. Vérifie toujours la forme du résultat.'
                : 'Erreur : 3 contre 2 sur le premier axe, aucune des deux longueurs ne vaut 1. NumPy refuse : « operands could not be broadcast together ».'}
            </Readout>
          </>}
        </Controls>
      </div>
    </div>
  );
}
