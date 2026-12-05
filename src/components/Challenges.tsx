import { useEffect, useState } from 'react';
import { readDone } from '../labs/challenge';

/** The « Défis » of a lab: ticked by the lab itself when the reader reaches the goal. */
export default function Challenges({ slug, items }: { slug: string; items: { id: string; text: string }[] }) {
  const [done, setDone] = useState<Record<string, number>>({});
  const [news, setNews] = useState('');
  useEffect(() => {
    setDone(readDone(slug));
    const on = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d?.slug !== slug) return;
      setDone(readDone(slug));
      const it = items.find((x) => x.id === d.id);
      if (it) setNews(`Défi réussi : ${it.text}`);
    };
    window.addEventListener('atlas-challenge', on);
    return () => window.removeEventListener('atlas-challenge', on);
  }, [slug]);
  const n = items.filter((x) => done[x.id]).length;
  return (
    <section className="challenges">
      <h2>Défis <span className="muted small num" style={{ fontFamily: 'var(--sans)', fontWeight: 400 }}>{n} sur {items.length}</span></h2>
      <p className="small muted" style={{ marginTop: 0 }}>Le lab les coche tout seul quand tu y arrives.</p>
      <ul>
        {items.map((x) => (
          <li key={x.id} className={done[x.id] ? 'ok' : ''}>
            <span className="mark" aria-hidden="true">{done[x.id] ? '✓' : '○'}</span>
            <span>{x.text}{done[x.id] ? <span className="sr-only"> (réussi)</span> : null}</span>
          </li>
        ))}
      </ul>
      <p className="sr-only" aria-live="polite">{news}</p>
      {news && <p className="challenge-toast" role="status">{news}</p>}
    </section>
  );
}
