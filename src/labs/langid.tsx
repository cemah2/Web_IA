import { useMemo, useState } from 'react';
import { Controls, Readout, Slider, Stage, fr, usePalette } from './ui';
import { usePre } from './pre';

type M = { fr: { total: number; counts: Record<string, number> }; en: { total: number; counts: Record<string, number> }; vocab: number };
const norm = (t: string) => t.toLowerCase().replace(/’/g, "'").replace(/[^a-zàâäçéèêëîïôöûùüÿœæ' ]+/g, ' ').replace(/\s+/g, ' ').trim();

/** A naive Bayes language detector on character trigrams, in the spirit of mini-project MP1, trained on Verne and Conan Doyle. */
export default function LangID() {
  const pal = usePalette();
  const m = usePre<M>('langid');
  const [text, setText] = useState('The train left the station at a quarter past eight.');
  const [alpha, setAlpha] = useState(1);
  const res = useMemo(() => {
    if (!m) return null;
    const grams: { g: string; d: number }[] = [];
    let lfr = Math.log(0.5), len = Math.log(0.5);
    for (const w of norm(text).split(' ').filter(Boolean)) {
      const s = ` ${w} `;
      for (let i = 0; i < s.length - 2; i++) {
        const g = s.slice(i, i + 3);
        const pf = Math.log(((m.fr.counts[g] ?? 0) + alpha) / (m.fr.total + alpha * m.vocab));
        const pe = Math.log(((m.en.counts[g] ?? 0) + alpha) / (m.en.total + alpha * m.vocab));
        lfr += pf; len += pe; grams.push({ g, d: pf - pe });
      }
    }
    const mx = Math.max(lfr, len), pf = Math.exp(lfr - mx) / (Math.exp(lfr - mx) + Math.exp(len - mx));
    return { pf, grams, diff: lfr - len };
  }, [m, text, alpha]);
  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.8rem' }}>
        <Stage height="auto" >
          <div style={{ padding: '1.2rem' }}>
            <label className="small muted" htmlFor="lid">Écris une phrase, en français ou en anglais</label>
            <textarea id="lid" value={text} onChange={(e) => setText(e.target.value)} rows={3} style={{ width: '100%', font: 'inherit', fontSize: '1.15rem', padding: '.6rem', marginTop: '.3rem', borderRadius: 6, border: '1px solid var(--rule-2)', background: 'var(--paper)', color: 'var(--ink)' }} />
            {res && (
              <>
                <div style={{ display: 'flex', height: 34, borderRadius: 6, overflow: 'hidden', margin: '1rem 0 .4rem', border: '1px solid var(--rule)' }}>
                  <div style={{ width: `${res.pf * 100}%`, background: pal.blue, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700, minWidth: res.pf > 0.08 ? undefined : 0 }}>{res.pf > 0.12 ? `français ${fr(res.pf * 100, 1)} %` : ''}</div>
                  <div style={{ flex: 1, background: pal.orange, color: '#fff', display: 'grid', placeItems: 'center', fontWeight: 700 }}>{res.pf < 0.88 ? `anglais ${fr((1 - res.pf) * 100, 1)} %` : ''}</div>
                </div>
                <p className="small muted" style={{ margin: '0 0 .8rem' }}>Chaque trigramme vote : bleu s'il est plus fréquent en français, orange en anglais ; l'intensité suit le log-rapport de probabilités.</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, fontFamily: 'ui-monospace, monospace' }}>
                  {res.grams.map((x, i) => {
                    const a = Math.min(1, Math.abs(x.d) / 3);
                    return <span key={i} title={`log P(fr) − log P(en) = ${fr(x.d, 2)}`} style={{ padding: '2px 4px', borderRadius: 3, background: x.d > 0 ? `rgba(42,120,214,${a})` : `rgba(235,104,52,${a})`, color: a > 0.6 ? '#fff' : 'var(--ink)', whiteSpace: 'pre' }}>{x.g.replace(/ /g, '·')}</span>;
                  })}
                </div>
              </>
            )}
          </div>
        </Stage>
      </div>
      <Controls>
        <Slider label="Lissage de Laplace α" value={alpha} min={0.01} max={5} onChange={setAlpha} />
        {res && <Readout>log P(texte | fr) − log P(texte | en) = <b>{fr(res.diff, 2)}</b><br />{res.grams.length} trigrammes</Readout>}
        <div className="seg">
          {['Il était une fois un voyageur pressé.', 'Elementary, my dear Watson.', 'Le weekend, je fais du jogging.', 'Chat', 'Paris'].map((s) => <button key={s} onClick={() => setText(s)}>{s}</button>)}
        </div>
        <p className="small muted" style={{ margin: 0 }}>Naïf : chaque trigramme est supposé indépendant des autres. Modèle appris ici sur Verne (français) et Conan Doyle (anglais) ; le mini-projet MP1 construit le sien de zéro.</p>
      </Controls>
    </div>
  );
}
