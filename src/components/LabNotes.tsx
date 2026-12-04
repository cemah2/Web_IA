import { useEffect, useState } from 'react';

const read = (k: string, d: any) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const write = (k: string, v: any) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };

/** 🔮 Predict before manipulating: the reader writes a guess, kept in this browser. */
export function Predict({ slug, question }: { slug: string; question: string }) {
  const key = `atlas-predict-${slug}`;
  const [text, setText] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => { const v = read(key, ''); setText(v); setSaved(!!v); }, [key]);
  return (
    <div className="callout predict" style={{ margin: '1.2rem 0' }}>
      <p style={{ margin: '0 0 .5rem' }}><b>🔮 Prédis avant de manipuler.</b> {question}</p>
      {saved ? (
        <p style={{ margin: 0 }}>
          <span className="muted">Ta prédiction :</span> {text}{' '}
          <button className="lab-btn" type="button" onClick={() => setSaved(false)}>Modifier</button>
        </p>
      ) : (
        <form style={{ display: 'flex', gap: '.5rem', flexWrap: 'wrap' }} onSubmit={(e) => { e.preventDefault(); write(key, text.trim()); setSaved(!!text.trim()); }}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Écris ton hypothèse en une phrase" aria-label="Ta prédiction"
            style={{ flex: '1 1 20rem', font: 'inherit', padding: '.45rem .6rem', borderRadius: 6, border: '1px solid var(--rule-2)', background: 'var(--paper)', color: 'var(--ink)' }} />
          <button className="lab-btn primary" type="submit">Enregistrer</button>
        </form>
      )}
    </div>
  );
}

/** « À observer » : a checklist, ticked as the reader checks each point in the lab. */
export function Observe({ slug, items }: { slug: string; items: string[] }) {
  const key = `atlas-observe-${slug}`;
  const [done, setDone] = useState<boolean[]>([]);
  useEffect(() => { setDone(read(key, [])); }, [key]);
  const toggle = (i: number) => {
    const next = [...done];
    next[i] = !next[i];
    setDone(next);
    write(key, next);
    const all = read('atlas-labs-done', {} as Record<string, number>);
    all[slug] = next.filter(Boolean).length;
    write('atlas-labs-done', all);
  };
  const n = done.filter(Boolean).length;
  return (
    <section className="observe">
      <h2>À observer <span className="muted small num" style={{ fontFamily: 'var(--sans)', fontWeight: 400 }}>{n} sur {items.length}</span></h2>
      <ol>
        {items.map((t, i) => (
          <li key={i}>
            <input type="checkbox" id={`obs-${i}`} checked={!!done[i]} onChange={() => toggle(i)} />
            <label htmlFor={`obs-${i}`}>{t}</label>
          </li>
        ))}
      </ol>
    </section>
  );
}
