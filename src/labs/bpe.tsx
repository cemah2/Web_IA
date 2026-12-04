import { useMemo, useState } from 'react';
import { Btn, Controls, Readout, Slider, Stage, fr, usePalette } from './ui';

const CORPUS = `Phileas Fogg était un homme exact. Il partit de Londres et fit le tour du monde en quatre-vingts jours. Passepartout, son domestique, le suivit de gare en gare et de port en port. Le train traversa les plaines, le paquebot traversa les mers, et Fogg gagna son pari contre les membres du Reform Club. Les voyageurs parlaient du voyage, des trains, des paquebots et des ports.`;

type Merge = { a: string; b: string; count: number };
function train(text: string, nMerges: number) {
  const words = text.toLowerCase().match(/[a-zàâäçéèêëîïôöûùüÿœ-]+/g) ?? [];
  const freq = new Map<string, number>();
  for (const w of words) freq.set(w, (freq.get(w) ?? 0) + 1);
  let seqs = [...freq.entries()].map(([w, c]) => ({ toks: [...w, '▁'], c }));
  const merges: Merge[] = [];
  for (let k = 0; k < nMerges; k++) {
    const pairs = new Map<string, number>();
    for (const s of seqs) for (let i = 0; i < s.toks.length - 1; i++) { const key = s.toks[i] + '\u0000' + s.toks[i + 1]; pairs.set(key, (pairs.get(key) ?? 0) + s.c); }
    let best = '', bc = 0;
    for (const [p, c] of pairs) if (c > bc) { bc = c; best = p; }
    if (bc < 2) break;
    const [a, b] = best.split('\u0000');
    merges.push({ a, b, count: bc });
    seqs = seqs.map((s) => { const t: string[] = []; for (let i = 0; i < s.toks.length; i++) { if (i < s.toks.length - 1 && s.toks[i] === a && s.toks[i + 1] === b) { t.push(a + b); i++; } else t.push(s.toks[i]); } return { toks: t, c: s.c }; });
  }
  return merges;
}
function encode(text: string, merges: Merge[]) {
  const words = text.toLowerCase().match(/[a-zàâäçéèêëîïôöûùüÿœ-]+|[^\sa-zàâäçéèêëîïôöûùüÿœ-]/g) ?? [];
  return words.map((w) => { let t = [...w, ...(w.match(/^[a-zàâäçéèêëîïôöûùüÿœ-]+$/) ? ['▁'] : [])]; for (const { a, b } of merges) { const o: string[] = []; for (let i = 0; i < t.length; i++) { if (i < t.length - 1 && t[i] === a && t[i + 1] === b) { o.push(a + b); i++; } else o.push(t[i]); } t = o; } return t; });
}

/** Byte-pair encoding: start from characters, merge the most frequent adjacent pair, again and again. */
export default function BPE() {
  const pal = usePalette();
  const [corpus, setCorpus] = useState(CORPUS);
  const [n, setN] = useState(20);
  const [input, setInput] = useState('Les voyageurs traversèrent le monde en train.');
  const merges = useMemo(() => train(corpus, 200), [corpus]);
  const used = merges.slice(0, n);
  const toks = encode(input, used);
  const flat = toks.flat();
  const vocab = new Set<string>([...corpus.toLowerCase()].filter((c) => /[a-zàâäçéèêëîïôöûùüÿœ-]/.test(c)));
  vocab.add('▁');
  used.forEach((m) => vocab.add(m.a + m.b));
  const colors = [pal.blue, pal.orange, pal.aqua, pal.yellow, pal.violet, pal.magenta];
  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.8rem' }}>
        <div className="lab-stage" style={{ minHeight: 0, padding: '1rem 1.2rem', background: 'var(--paper)' }}>
          <label className="small muted" htmlFor="bpe-in">Texte à découper</label>
          <input id="bpe-in" value={input} onChange={(e) => setInput(e.target.value)} style={{ width: '100%', font: 'inherit', fontSize: '1.1rem', padding: '.5rem .7rem', margin: '.3rem 0 1rem', borderRadius: 6, border: '1px solid var(--rule-2)', background: 'var(--paper)', color: 'var(--ink)' }} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, fontSize: '1.15rem' }} aria-label="Tokens">
            {flat.map((t, i) => <span key={i} style={{ padding: '.15rem .35rem', borderRadius: 4, background: colors[i % colors.length] + '33', border: `1px solid ${colors[i % colors.length]}`, fontFamily: 'ui-monospace, monospace' }}>{t}</span>)}
          </div>
          <p className="small muted" style={{ margin: '.8rem 0 0' }}>▁ marque la fin d'un mot. {flat.length} tokens pour {input.length} caractères (≈ {fr(input.length / Math.max(1, flat.length), 1)} caractères par token).</p>
        </div>
        <div className="lab-stage" style={{ minHeight: 0, padding: '.8rem 1.2rem', background: 'var(--paper)', maxHeight: 260, overflow: 'auto' }}>
          <p className="small" style={{ margin: '0 0 .4rem' }}><b>Les fusions apprises, dans l'ordre</b> (paire → nouveau token, nombre d'occurrences)</p>
          <ol className="small num" style={{ columns: 3, margin: 0, paddingLeft: '1.4rem' }}>
            {merges.slice(0, Math.max(n, 30)).map((m, i) => <li key={i} style={{ opacity: i < n ? 1 : 0.35 }}><code>{m.a}</code> + <code>{m.b}</code> → <code>{m.a + m.b}</code> ({m.count})</li>)}
          </ol>
        </div>
      </div>
      <Controls>
        <Slider label="Nombre de fusions" value={n} min={0} max={Math.min(150, merges.length)} step={1} onChange={(v) => setN(Math.round(v))} format={(v) => String(v)} />
        <div style={{ display: 'flex', gap: 6 }}><Btn onClick={() => setN((x) => Math.min(merges.length, x + 1))}>+1 fusion</Btn><Btn onClick={() => setN(0)}>Caractères seuls</Btn></div>
        <Readout>taille du vocabulaire : <b>{vocab.size}</b><br />tokens du texte : <b>{flat.length}</b></Readout>
        <label className="small muted" htmlFor="bpe-c">Corpus d'entraînement (modifiable)</label>
        <textarea id="bpe-c" value={corpus} onChange={(e) => setCorpus(e.target.value)} rows={9} style={{ font: 'inherit', fontSize: '.85rem', padding: '.4rem', borderRadius: 6, border: '1px solid var(--rule-2)', background: 'var(--paper)', color: 'var(--ink)' }} />
        <p className="small muted" style={{ margin: 0 }}>Un mot absent du corpus se découpe quand même, en morceaux connus : c'est ce qui évite les mots inconnus.</p>
      </Controls>
    </div>
  );
}
