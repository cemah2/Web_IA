import { useMemo, useState } from 'react';
import { Btn, Controls, Readout, Seg, Stage, fr, usePalette } from './ui';
import { usePre } from './pre';

type Dec = { prompt: string; vocab: string[]; logits: number[]; samples: Record<string, string[]>; model?: string };

/** Temperature, top-k and top-p on a real next-token distribution (the mini-GPT of B3, SmolLM2 in B4). */
export default function Echantillonnage() {
  const pal = usePalette();
  const [which, setWhich] = useState<'b3' | 'b4'>('b3');
  const d = usePre<Dec>(`decoding_${which}`);
  const Ts = which === 'b3' ? [0.2, 0.7, 1.0, 2.0] : [0.3, 0.7, 1.0, 1.5];
  const Ks = which === 'b3' ? [1, 5, 20, null] : [1, 5, 50, null];
  const [ti, setTi] = useState(2);
  const [ki, setKi] = useState(3);
  const [pv, setPv] = useState(1.0);
  const [drawn, setDrawn] = useState<string[]>([]);
  const T = Ts[ti], K = Ks[ki];
  const dist = useMemo(() => {
    if (!d) return [];
    const z = d.logits.map((l) => l / T), m = Math.max(...z);
    let p = z.map((v) => Math.exp(v - m)); const s = p.reduce((a, b) => a + b, 0); p = p.map((v) => v / s);
    const order = p.map((v, i) => [v, i] as [number, number]).sort((a, b) => b[0] - a[0]);
    const keep = new Set<number>(); let cum = 0;
    order.forEach(([v, i], r) => { if ((K == null || r < K) && (cum < pv || r === 0)) { keep.add(i); } cum += v; });
    const kept = order.filter(([, i]) => keep.has(i)), z2 = kept.reduce((a, [v]) => a + v, 0);
    return order.slice(0, 30).map(([v, i]) => ({ tok: d.vocab[i], p: v, q: keep.has(i) ? v / z2 : 0 }));
  }, [d, T, K, pv]);
  const kept = dist.filter((x) => x.q > 0).length;
  const entropy = dist.reduce((s, x) => s - (x.q > 0 ? x.q * Math.log2(x.q) : 0), 0);
  const pyf = (x: number) => (Number.isInteger(x) ? x.toFixed(1) : String(x));
  const key = `[${pyf(T)}, ${K == null ? 'null' : K}, ${pyf(pv)}]`;
  const samples = d?.samples[key] ?? [];
  const sample = () => { const u = Math.random(); let c = 0; for (const x of dist) { c += x.q; if (u <= c) { setDrawn((a) => [x.tok, ...a].slice(0, 12)); return; } } };
  const show = (t: string) => (t === '␣' ? '␣ (espace)' : t === '↵' ? '↵ (ligne)' : t);
  const mx = Math.max(...dist.map((x) => Math.max(x.p, x.q)), 0.01);
  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.8rem' }}>
        <div className="lab-stage" style={{ minHeight: 0, padding: '1rem 1.1rem', background: 'var(--paper)' }}>
          <p className="small muted" style={{ margin: 0 }}>{which === 'b3' ? 'Le mini-GPT par caractères du chapitre B3, après le début de phrase :' : `${d?.model ?? 'SmolLM2'} (chapitre B4), mot suivant après :`}</p>
          <p style={{ fontFamily: 'var(--serif)', fontSize: '1.3rem', margin: '.3rem 0 .8rem' }}>« {d?.prompt}<span style={{ color: pal.orange }}>▍</span> »</p>
          <div role="list" aria-label="Probabilités des tokens suivants">
            {dist.map((x, i) => (
              <div key={i} role="listitem" style={{ display: 'grid', gridTemplateColumns: '8rem minmax(0,1fr) 7rem', gap: '.6rem', alignItems: 'center', fontSize: '.88rem', margin: '1px 0', opacity: x.q > 0 ? 1 : 0.45 }}>
                <code style={{ background: 'none' }}>{show(x.tok)}</code>
                <span style={{ position: 'relative', height: 14 }}>
                  <span style={{ position: 'absolute', left: 0, top: 0, height: 6, width: `${(x.p / mx) * 100}%`, background: pal.blue, borderRadius: 2 }} />
                  <span style={{ position: 'absolute', left: 0, top: 7, height: 6, width: `${(x.q / mx) * 100}%`, background: pal.orange, borderRadius: 2 }} />
                </span>
                <span className="num" style={{ textAlign: 'right' }}>{fr(x.p * 100, 1)} → <b>{fr(x.q * 100, 1)} %</b></span>
              </div>
            ))}
          </div>
        </div>
        <div className="readout">
          <b>Suites générées avec ces réglages</b> (précalculées dans le dépôt, 5 tirages) :
          <ol style={{ margin: '.3rem 0 0', paddingLeft: '1.2rem' }}>{samples.map((s, i) => <li key={i}><code style={{ background: 'none', whiteSpace: 'pre-wrap' }}>{s}</code></li>)}</ol>
        </div>
      </div>
      <Controls>
        <Seg label="Modèle" value={which} options={[['b3', 'mini-GPT (B3)'], ['b4', 'SmolLM2 (B4)']]} onChange={(v) => { setWhich(v); setDrawn([]); }} />
        <Seg label="Température T" value={String(ti)} options={Ts.map((t, i) => [String(i), fr(t, 1)] as [string, string])} onChange={(v) => setTi(Number(v))} />
        <Seg label="top-k" value={String(ki)} options={Ks.map((k, i) => [String(i), k == null ? 'aucun' : String(k)] as [string, string])} onChange={(v) => setKi(Number(v))} />
        <Seg label="top-p (nucleus)" value={String(pv)} options={[['0.5', '0,5'], ['0.9', '0,9'], ['1', '1 (aucun)']]} onChange={(v) => setPv(Number(v))} />
        <Btn primary onClick={sample}>Tirer un token</Btn>
        {drawn.length > 0 && <Readout>tirages : {drawn.map((t, i) => <code key={i} style={{ marginRight: 4 }}>{show(t)}</code>)}</Readout>}
        <Readout>
          tokens gardés : <b>{kept}{dist.length === 30 && kept === 30 ? '+' : ''}</b><br />
          entropie de la loi tirée : <b>{fr(entropy, 2)} bits</b><br />
          <span style={{ color: pal.blue }}>bleu</span> : softmax(logits / T) ; <span style={{ color: pal.orange }}>orange</span> : après filtrage et renormalisation
        </Readout>
      </Controls>
    </div>
  );
}
