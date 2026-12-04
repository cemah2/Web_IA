import { useMemo, useState } from 'react';
import { Btn, Controls, Legend, Readout, Seg, Slider, Stage, fr, rng, useCanvas, usePalette } from './ui';
import { Plot, field, midTone } from './plot';

type Pt = { x: number; y: number; c: number };
type Node = { leaf: true; p: number; n: number } | { leaf: false; f: 0 | 1; t: number; l: Node; r: Node; n: number; gain: number };

function makeData(kind: string, seed: number, noise: number): Pt[] {
  const r = rng(seed), out: Pt[] = [];
  for (let i = 0; i < 300; i++) {
    const x = r.u() * 4 - 2, y = r.u() * 4 - 2;
    let c = kind === 'diagonale' ? (y > x * 0.8 + 0.1 ? 1 : 0) : kind === 'cercle' ? (x * x + y * y < 1.6 ? 1 : 0) : (Math.sin(2 * x) > y * 0.8 ? 1 : 0);
    if (r.u() < noise) c = 1 - c;
    out.push({ x, y, c });
  }
  return out;
}
const gini = (n1: number, n: number) => (n ? 1 - (n1 / n) ** 2 - (1 - n1 / n) ** 2 : 0);
function grow(pts: Pt[], depth: number, minLeaf: number, r: () => number, feats: number[] = [0, 1]): Node {
  const n = pts.length, n1 = pts.reduce((s, p) => s + p.c, 0);
  if (depth === 0 || n < 2 * minLeaf || n1 === 0 || n1 === n) return { leaf: true, p: n1 / Math.max(1, n), n };
  let best = { g: -1, f: 0 as 0 | 1, t: 0 };
  const g0 = gini(n1, n);
  for (const f of feats as (0 | 1)[]) {
    const s = [...pts].sort((a, b) => (f ? a.y - b.y : a.x - b.x));
    let left1 = 0;
    for (let i = 0; i < n - 1; i++) {
      left1 += s[i].c;
      const nl = i + 1, nr = n - nl;
      if (nl < minLeaf || nr < minLeaf) continue;
      const v = f ? s[i].y : s[i].x, v2 = f ? s[i + 1].y : s[i + 1].x;
      if (v === v2) continue;
      const g = g0 - (nl / n) * gini(left1, nl) - (nr / n) * gini(n1 - left1, nr);
      if (g > best.g) best = { g, f, t: (v + v2) / 2 };
    }
  }
  if (best.g <= 1e-9) return { leaf: true, p: n1 / n, n };
  const L = pts.filter((p) => (best.f ? p.y : p.x) <= best.t), R = pts.filter((p) => (best.f ? p.y : p.x) > best.t);
  return { leaf: false, f: best.f, t: best.t, n, gain: best.g, l: grow(L, depth - 1, minLeaf, r, feats), r: grow(R, depth - 1, minLeaf, r, feats) };
}
const predict = (nd: Node, x: number, y: number): number => (nd.leaf ? nd.p : predict(((nd.f ? y : x) <= nd.t ? nd.l : nd.r), x, y));
const countLeaves = (nd: Node): number => (nd.leaf ? 1 : countLeaves(nd.l) + countLeaves(nd.r));

/** A decision tree grows split by split (Gini); a random forest averages trees grown on bootstrap samples. */
export default function Arbre() {
  const pal = usePalette();
  const [kind, setKind] = useState('vague');
  const [noise, setNoise] = useState(0.08);
  const [depth, setDepth] = useState(3);
  const [minLeaf, setMinLeaf] = useState(3);
  const [mode, setMode] = useState<'arbre' | 'foret'>('arbre');
  const [nTrees, setNTrees] = useState(25);
  const [seed, setSeed] = useState(1);
  const all = useMemo(() => makeData(kind, seed, noise), [kind, seed, noise]);
  const train = all.slice(0, 200), test = all.slice(200);
  const models = useMemo(() => {
    const r = rng(seed * 7);
    if (mode === 'arbre') return [grow(train, depth, minLeaf, r.u)];
    return Array.from({ length: nTrees }, () => {
      const boot = Array.from({ length: train.length }, () => train[Math.floor(r.u() * train.length)]);
      return grow(boot, depth, minLeaf, r.u);
    });
  }, [train, depth, minLeaf, mode, nTrees, seed]);
  const pr = (x: number, y: number) => models.reduce((s, m) => s + predict(m, x, y), 0) / models.length;
  const acc = (set: Pt[]) => set.reduce((s, p) => s + ((pr(p.x, p.y) > 0.5 ? 1 : 0) === p.c ? 1 : 0), 0) / set.length;
  const ref = useCanvas((ctx, W, H) => {
    const asp = W / H;
    const pl = new Plot(ctx, W, H, pal, [-2.2 * Math.max(1, asp * 0.9), 2.2 * Math.max(1, asp * 0.9)], [-2.2, 2.2], [30, 10, 10, 22]);
    pl.clear();
    field(pl, pr, pal.blue, pal.orange, midTone(pal), mode === 'arbre' ? 160 : 90, 0.85);
    pl.axes({ grid: false });
    for (const p of train) pl.dot(p.x, p.y, p.c ? pal.orange : pal.blue, 3.8, pal.dark ? '#0b1027' : '#fff');
    for (const p of test) pl.dot(p.x, p.y, p.c ? pal.orange : pal.blue, 3.8, undefined, true);
  }, [pal, models, train]);
  return (
    <div className="lab-grid">
      <Stage height={520} overlay={<>{mode === 'arbre' ? `${countLeaves(models[0])} feuilles` : `${nTrees} arbres moyennés`}</>} hint="pleins : entraînement · creux : test">
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Régions de décision d'un arbre ou d'une forêt" />
      </Stage>
      <Controls>
        <Seg label="Données" value={kind} options={[['vague', 'Vague'], ['cercle', 'Cercle'], ['diagonale', 'Diagonale']]} onChange={setKind} />
        <Slider label="Étiquettes bruitées" value={noise} min={0} max={0.3} onChange={setNoise} format={(v) => `${Math.round(v * 100)} %`} />
        <Seg label="Modèle" value={mode} options={[['arbre', 'Un arbre'], ['foret', 'Forêt aléatoire (bagging)']]} onChange={setMode} />
        <Slider label="Profondeur maximale" value={depth} min={1} max={12} step={1} onChange={(v) => setDepth(Math.round(v))} format={(v) => String(v)} />
        <Slider label="Exemples minimum par feuille" value={minLeaf} min={1} max={30} step={1} onChange={(v) => setMinLeaf(Math.round(v))} format={(v) => String(v)} />
        {mode === 'foret' && <Slider label="Nombre d'arbres" value={nTrees} min={1} max={80} step={1} onChange={(v) => setNTrees(Math.round(v))} format={(v) => String(v)} />}
        <Btn onClick={() => setSeed((s) => s + 1)}>Nouvelles données</Btn>
        <Legend items={[[pal.blue, 'classe 0'], [pal.orange, 'classe 1']]} />
        <Readout>
          précision entraînement : <b>{fr(acc(train) * 100, 1)} %</b><br />
          précision test : <b>{fr(acc(test) * 100, 1)} %</b>
        </Readout>
        <p className="small muted" style={{ margin: 0 }}>Un arbre coupe toujours parallèlement aux axes : la diagonale devient un escalier. La forêt adoucit l'escalier en moyennant.</p>
      </Controls>
    </div>
  );
}
