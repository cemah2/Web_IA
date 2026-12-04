import { useEffect, useMemo, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import { Scene } from './three-common';
import { Btn, Controls, Readout, Seg, Stage, fr, usePalette } from './ui';
import { base } from './pre';

type Doc = { lang: string; book: string; text: string };
const MODELS: Record<string, [string, string]> = {
  mini: ['Xenova/all-MiniLM-L6-v2', 'MiniLM (anglais, ≈ 23 Mo)'],
  multi: ['Xenova/paraphrase-multilingual-MiniLM-L12-v2', 'MiniLM multilingue (≈ 120 Mo)'],
};

/** Semantic search with a real sentence-embedding model running in the browser (Transformers.js): the retrieval step of a RAG. */
export default function RAG() {
  const pal = usePalette();
  const [docs, setDocs] = useState<Doc[]>([]);
  const [mk, setMk] = useState<'mini' | 'multi'>('mini');
  const [status, setStatus] = useState('');
  const [progress, setProgress] = useState(0);
  const [E, setE] = useState<Float32Array[] | null>(null);
  const [q, setQ] = useState('a mysterious letter arrives at Baker Street');
  const [qv, setQv] = useState<Float32Array | null>(null);
  const [started, setStarted] = useState(false);
  const pipe = useRef<any>(null);
  useEffect(() => { fetch(`${base()}wb/pre/rag_corpus.json`).then((r) => r.json()).then(setDocs); }, []);
  const start = async (key = mk) => {
    setStarted(true); setE(null); setQv(null);
    setStatus('Téléchargement du modèle depuis le Hugging Face Hub…');
    try {
      const { pipeline, env } = await import('@huggingface/transformers');
      env.allowLocalModels = false;
      let device: 'webgpu' | 'wasm' = 'wasm';
      try { const gpu = (navigator as any).gpu; if (gpu && (await gpu.requestAdapter())) device = 'webgpu'; } catch { device = 'wasm'; }
      const make = (dev: 'webgpu' | 'wasm') => pipeline('feature-extraction', MODELS[key][0], {
        device: dev as any, dtype: dev === 'webgpu' ? 'fp32' : 'q8',
        progress_callback: (p: any) => { if (p.status === 'progress' && p.total) setProgress(p.loaded / p.total); },
      } as any);
      try { pipe.current = await make(device); } catch (e) { if (device === 'wasm') throw e; device = 'wasm'; pipe.current = await make('wasm'); }
      setStatus(`Encodage des ${docs.length} paragraphes (${device === 'webgpu' ? 'WebGPU' : 'WebAssembly'})…`);
      const out: Float32Array[] = [];
      for (let i = 0; i < docs.length; i += 16) {
        const batch = docs.slice(i, i + 16).map((d) => d.text);
        const t = await pipe.current(batch, { pooling: 'mean', normalize: true });
        const dim = t.dims[1];
        for (let k = 0; k < batch.length; k++) out.push(Float32Array.from(t.data.slice(k * dim, (k + 1) * dim)));
        setProgress((i + 16) / docs.length);
      }
      setE(out); setStatus('');
      await search();
    } catch (e: any) { setStatus(`Le modèle n'a pas pu être chargé : ${String(e?.message ?? e).slice(0, 160)}`); }
  };
  const search = async (text = q) => {
    if (!pipe.current) return;
    const t = await pipe.current([text], { pooling: 'mean', normalize: true });
    setQv(Float32Array.from(t.data));
  };
  const scores = useMemo(() => (E && qv ? E.map((e) => e.reduce((s, x, i) => s + x * qv[i], 0)) : []), [E, qv]);
  const top = scores.map((s, i) => [s, i] as [number, number]).sort((a, b) => b[0] - a[0]).slice(0, 5);
  // 3D view: PCA of the document embeddings by power iteration
  const proj = useMemo(() => {
    if (!E) return null;
    const n = E.length, d = E[0].length, mean = new Float32Array(d);
    for (const e of E) for (let i = 0; i < d; i++) mean[i] += e[i] / n;
    const X = E.map((e) => e.map((x, i) => x - mean[i]));
    const comps: Float32Array[] = [];
    for (let c = 0; c < 3; c++) {
      let v = Float32Array.from({ length: d }, (_, i) => Math.sin(i * (c + 1.3)));
      for (let it = 0; it < 30; it++) {
        const s = X.map((x) => x.reduce((t, xi, i) => t + xi * v[i], 0));
        const w = new Float32Array(d); X.forEach((x, k) => { for (let i = 0; i < d; i++) w[i] += x[i] * s[k]; });
        for (const p of comps) { const dp = w.reduce((t, wi, i) => t + wi * p[i], 0); for (let i = 0; i < d; i++) w[i] -= dp * p[i]; }
        const nn = Math.hypot(...w) || 1; v = w.map((x) => x / nn);
      }
      comps.push(v);
    }
    const P = (e: Float32Array) => comps.map((p) => e.reduce((t, x, i) => t + (x - mean[i]) * p[i], 0) * 6) as [number, number, number];
    return { pts: E.map(P), P };
  }, [E]);
  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.8rem' }}>
        <Stage height={420} overlay={E ? `${docs.length} paragraphes, projetés en 3D (ACP)` : undefined} hint={E ? 'bleu : Holmes · vert : Verne · orange : ta requête' : undefined}>
          {!started && (
            <div className="lab-loading" style={{ padding: '1rem' }}>
              <div style={{ maxWidth: '44ch', textAlign: 'center' }}>
                <p>Ce lab télécharge un vrai modèle d'embeddings de phrases ({MODELS[mk][1]}) et le fait tourner dans ton navigateur.</p>
                <Btn primary onClick={() => start()}>Charger le modèle</Btn>
              </div>
            </div>
          )}
          {started && !E && <div className="lab-loading"><div style={{ textAlign: 'center' }}><p>{status}</p><div style={{ width: 260, height: 8, background: 'var(--paper-3)', borderRadius: 4 }}><i style={{ display: 'block', height: '100%', width: `${Math.min(100, progress * 100)}%`, background: pal.orange, borderRadius: 4 }} /></div></div></div>}
          {proj && (
            <Scene pal={pal} camera={[4, -4, 3]}>
              <points>
                <bufferGeometry>
                  <bufferAttribute attach="attributes-position" args={[new Float32Array(proj.pts.flat()), 3]} />
                  <bufferAttribute attach="attributes-color" args={[new Float32Array(docs.flatMap((d, i) => { const hit = top.some(([, j]) => j === i); const c = hit ? [0.92, 0.41, 0.2] : d.lang === 'en' ? [0.16, 0.47, 0.84] : [0.1, 0.69, 0.48]; return c; })), 3]} />
                </bufferGeometry>
                <pointsMaterial size={0.12} vertexColors />
              </points>
              {qv && (() => { const p = proj.P(qv); return <mesh position={p}><sphereGeometry args={[0.1, 16, 12]} /><meshBasicMaterial color={pal.orange} /><Html center style={{ transform: 'translateY(-16px)' }}><span className="lab-label">requête</span></Html></mesh>; })()}
            </Scene>
          )}
        </Stage>
        {top.length > 0 && (
          <ol className="list-rows" style={{ listStyle: 'none' }}>
            {top.map(([s, i], k) => (
              <li key={i} style={{ padding: '.6rem .4rem' }}>
                <span className="num" style={{ color: pal.orange, fontWeight: 700 }}>{k + 1}. cosinus {fr(s, 3)}</span> <span className="small muted">({docs[i].book})</span>
                <p style={{ margin: '.2rem 0 0' }}>{docs[i].text}</p>
              </li>
            ))}
          </ol>
        )}
      </div>
      <Controls>
        <Seg label="Modèle" value={mk} options={Object.entries(MODELS).map(([k, v]) => [k, v[1]]) as any} onChange={(v) => { setMk(v as any); if (started) start(v as any); }} />
        <form className="ctl" onSubmit={(e) => { e.preventDefault(); search(); }}>
          <label><span>Ta question</span></label>
          <textarea value={q} onChange={(e) => setQ(e.target.value)} rows={3} style={{ font: 'inherit', padding: '.4rem', borderRadius: 6, border: '1px solid var(--rule-2)', background: 'var(--paper)', color: 'var(--ink)' }} />
          <Btn primary onClick={() => search()} disabled={!E}>Chercher</Btn>
        </form>
        <div className="seg">
          {['a mysterious letter arrives at Baker Street', 'a bet on a journey around the world', 'un éléphant traverse la forêt', 'Holmes plays the violin'].map((s) => <button key={s} onClick={() => { setQ(s); search(s); }} disabled={!E}>{s}</button>)}
        </div>
        <Readout>
          Chaque paragraphe devient un vecteur ; la requête aussi. On garde les plus proches au sens du cosinus : c'est l'étape « retrieval » d'un RAG, avant de donner ces passages à un LLM.
        </Readout>
        <p className="small muted" style={{ margin: 0 }}>Le modèle anglais comprend mal le français : compare avec le modèle multilingue. Modèles téléchargés depuis le Hugging Face Hub et mis en cache par ton navigateur.</p>
      </Controls>
    </div>
  );
}
