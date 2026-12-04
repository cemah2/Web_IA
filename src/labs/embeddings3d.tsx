import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { Html, Line } from '@react-three/drei';
import { Scene } from './three-common';
import { Controls, Readout, Seg, Slider, Stage, fr, usePalette } from './ui';

type Data = { title: string; words: string[]; freq: number[]; xyz: [number, number, number][]; vec: number[][] };
const base = () => (import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : import.meta.env.BASE_URL + '/');

function kmeans(V: Float64Array[], k: number, iters = 25) {
  const n = V.length, d = V[0].length;
  const C = Array.from({ length: k }, (_, i) => Float64Array.from(V[Math.floor((i * n) / k)]));
  const lab = new Int32Array(n);
  for (let it = 0; it < iters; it++) {
    for (let i = 0; i < n; i++) {
      let best = -Infinity, bj = 0;
      for (let j = 0; j < k; j++) { let s = 0; for (let t = 0; t < d; t++) s += V[i][t] * C[j][t]; if (s > best) { best = s; bj = j; } }
      lab[i] = bj;
    }
    for (let j = 0; j < k; j++) {
      const m = new Float64Array(d); let c = 0;
      for (let i = 0; i < n; i++) if (lab[i] === j) { c++; for (let t = 0; t < d; t++) m[t] += V[i][t]; }
      if (c) { const nn = Math.hypot(...m) || 1; for (let t = 0; t < d; t++) C[j][t] = m[t] / nn; }
    }
  }
  return lab;
}

export default function Embeddings3D() {
  const pal = usePalette();
  const [corpus, setCorpus] = useState<'verne' | 'holmes'>('verne');
  const [data, setData] = useState<Data | null>(null);
  const [sel, setSel] = useState<number>(-1);
  const [q, setQ] = useState('');
  const [nLabels, setNLabels] = useState(45);
  const [hover, setHover] = useState(-1);

  useEffect(() => {
    setData(null); setSel(-1);
    fetch(`${base()}wb/embeddings/${corpus}.json`).then((r) => r.json()).then((d) => {
      setData(d);
      const start = d.words.indexOf(corpus === 'verne' ? 'fogg' : 'holmes');
      setSel(start);
    });
  }, [corpus]);

  const V = useMemo(() => (data ? data.vec.map((v) => { const a = Float64Array.from(v); const n = Math.hypot(...a) || 1; return a.map((x) => x / n); }) : []), [data]);
  const clusters = useMemo(() => (V.length ? kmeans(V, 6) : new Int32Array()), [V]);
  const neigh = useMemo(() => {
    if (sel < 0 || !V.length) return [];
    return V.map((v, i) => [i, v.reduce((s, x, t) => s + x * V[sel][t], 0)] as [number, number]).filter(([i]) => i !== sel).sort((a, b) => b[1] - a[1]).slice(0, 10);
  }, [sel, V]);
  const ccol = [pal.blue, pal.orange, pal.aqua, pal.yellow, pal.violet, pal.magenta];

  const pointsGeo = useMemo(() => {
    if (!data) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(data.xyz.flat(), 3));
    const cols: number[] = [];
    data.xyz.forEach((_, i) => { const c = new THREE.Color(ccol[clusters[i] % ccol.length]); cols.push(c.r, c.g, c.b); });
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    return g;
  }, [data, clusters, pal]);

  const find = (w: string) => { if (!data) return; const i = data.words.indexOf(w.trim().toLowerCase()); if (i >= 0) setSel(i); };
  const labelSet = new Set<number>(Array.from({ length: Math.min(nLabels, data?.words.length ?? 0) }, (_, i) => i));
  if (sel >= 0) { labelSet.add(sel); neigh.slice(0, 6).forEach(([i]) => labelSet.add(i)); }
  if (hover >= 0) labelSet.add(hover);

  return (
    <div className="lab-grid">
      <Stage height={580} overlay={data ? <>{data.title} · {data.words.length} mots</> : 'Chargement…'} hint="Clique un point · glisse pour tourner">
        {data && pointsGeo && (
          <Scene pal={pal} camera={[5.5, -5.5, 3.8]} autoRotate={sel < 0}>
            <points geometry={pointsGeo}
              onPointerDown={(e) => { e.stopPropagation(); if (e.index != null) setSel(e.index); }}
              onPointerMove={(e) => { if (e.index != null) setHover(e.index); }} onPointerOut={() => setHover(-1)}>
              <pointsMaterial size={0.09} vertexColors sizeAttenuation transparent opacity={0.9} />
            </points>
            {sel >= 0 && neigh.slice(0, 8).map(([i]) => <Line key={i} points={[data.xyz[sel], data.xyz[i]]} color={pal.orange} lineWidth={1.5} transparent opacity={0.7} />)}
            {sel >= 0 && <mesh position={data.xyz[sel]}><sphereGeometry args={[0.07, 16, 12]} /><meshBasicMaterial color={pal.orange} /></mesh>}
            {[...labelSet].map((i) => (
              <Html key={i} position={data.xyz[i]} center zIndexRange={[10, 0]} style={{ transform: 'translateY(-12px)' }}>
                <span className="lab-label" style={{ fontWeight: i === sel ? 800 : 600, color: i === sel ? pal.orange : undefined, fontSize: i === sel ? 15 : 12 }}>{data.words[i]}</span>
              </Html>
            ))}
          </Scene>
        )}
      </Stage>
      <Controls>
        <Seg label="Corpus" value={corpus} options={[['verne', 'Verne (français)'], ['holmes', 'Holmes (anglais)']]} onChange={setCorpus} />
        <form onSubmit={(e) => { e.preventDefault(); find(q); }} className="ctl">
          <label><span>Chercher un mot</span></label>
          <div style={{ display: 'flex', gap: 6 }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} list="emb-words" placeholder={corpus === 'verne' ? 'navire, train, minutes…' : 'door, money, street…'}
              style={{ flex: 1, font: 'inherit', padding: '.3rem .45rem', borderRadius: 4, border: '1px solid var(--rule-2)', background: 'var(--paper)', color: 'var(--ink)' }} />
            <button className="lab-btn primary" type="submit">Voir</button>
          </div>
          <datalist id="emb-words">{data?.words.slice(0, 400).map((w) => <option key={w} value={w} />)}</datalist>
        </form>
        <Slider label="Mots étiquetés" value={nLabels} min={0} max={150} step={5} onChange={(v) => setNLabels(Math.round(v))} format={(v) => String(v)} />
        {sel >= 0 && data && (
          <Readout>
            voisins de <b>{data.words[sel]}</b> (cosinus en dimension 48) :
            <ol style={{ margin: '.3rem 0 0', paddingLeft: '1.2rem' }}>
              {neigh.map(([i, s]) => <li key={i}><button className="lab-btn" style={{ padding: '0 .3rem', border: 0, background: 'none', color: 'var(--blue)' }} onClick={() => setSel(i)}>{data.words[i]}</button> {fr(s, 2)}</li>)}
            </ol>
          </Readout>
        )}
        <p className="small muted" style={{ margin: 0 }}>Les couleurs sont six groupes trouvés par k-means sur les vecteurs (pas sur la projection 3D).</p>
      </Controls>
    </div>
  );
}
