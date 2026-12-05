import { useEffect, useMemo, useRef, useState } from 'react';

type Ch = { key: string; id: string; title: string; repo: 'ia' | 'maths'; url: string };
type Lab = { slug: string; title: string; theme: string; url: string; nObs: number; challenges: string[] };
type Props = { chapters: Ch[]; labs: Lab[]; themes: Record<string, string>; flashcardsTotal: number; revisionUrl: string };

const read = (k: string, d: any) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);

function Bar({ value, total, label }: { value: number; total: number; label: string }) {
  return (
    <div className="pg-bar">
      <div className="pg-bar-head"><span>{label}</span><b>{value} sur {total}</b></div>
      <div className="pg-track" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={value} aria-label={label}>
        <i style={{ width: `${pct(value, total)}%` }} />
      </div>
    </div>
  );
}

/** « Ma progression » : everything the site keeps in this browser, in one place, with a backup file. */
export default function Progress({ chapters, labs, themes, flashcardsTotal, revisionUrl }: Props) {
  const [tick, setTick] = useState(0);
  const [msg, setMsg] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const s = useMemo(() => {
    const done: Record<string, boolean> = read('atlas-done', {});
    const seen: Record<string, number> = read('atlas-seen', {});
    const labsSeen: Record<string, number> = read('atlas-labs-seen', {});
    const fsrs: Record<string, any> = read('atlas-fsrs', {});
    const now = Date.now();
    const cards = Object.values(fsrs);
    const due = cards.filter((c: any) => new Date(c.due).getTime() <= now).length;
    const solid = cards.filter((c: any) => (c.stability ?? 0) >= 21).length;
    const perLab = labs.map((l) => {
      const obs: boolean[] = read(`atlas-observe-${l.slug}`, []);
      const ch: Record<string, number> = read(`atlas-challenges-${l.slug}`, {});
      return {
        ...l, seen: !!labsSeen[l.slug], predicted: !!read(`atlas-predict-${l.slug}`, ''),
        obs: obs.filter(Boolean).length, ch: l.challenges.filter((id) => ch[id]).length,
      };
    });
    const next = chapters.find((c) => !done[c.key]);
    const lastSeen = Object.entries(seen).sort((a, b) => b[1] - a[1])[0]?.[0];
    return {
      done: chapters.filter((c) => done[c.key]).length, seen: chapters.filter((c) => seen[c.key]).length,
      next, last: chapters.find((c) => c.key === lastSeen), perLab, cards: cards.length, due, solid,
    };
  }, [tick]);
  useEffect(() => { const on = () => setTick((t) => t + 1); window.addEventListener('storage', on); return () => window.removeEventListener('storage', on); }, []);

  const keys = () => { const out: string[] = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i)!; if (k.startsWith('atlas-')) out.push(k); } } catch { /* no storage */ } return out; };
  const exportAll = () => {
    const data: Record<string, string> = {};
    for (const k of keys()) data[k] = localStorage.getItem(k)!;
    const blob = new Blob([JSON.stringify({ app: 'atlas-workbooks', version: 1, date: new Date().toISOString(), data }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `atlas-progression-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setMsg(`Sauvegarde téléchargée : ${Object.keys(data).length} éléments.`);
  };
  const importFile = async (f?: File) => {
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      const data = j?.data;
      if (j?.app !== 'atlas-workbooks' || typeof data !== 'object') throw new Error('format');
      const entries = Object.entries(data).filter(([k, v]) => k.startsWith('atlas-') && typeof v === 'string') as [string, string][];
      if (!confirm(`Remplacer ta progression dans ce navigateur par celle du fichier (${entries.length} éléments, du ${String(j.date).slice(0, 10)}) ?`)) return;
      for (const k of keys()) if (k !== 'atlas-theme') localStorage.removeItem(k);
      for (const [k, v] of entries) localStorage.setItem(k, v);
      setTick((t) => t + 1);
      setMsg('Progression importée.');
    } catch { setMsg('Ce fichier n\'est pas une sauvegarde de l\'Atlas.'); }
    if (file.current) file.current.value = '';
  };
  const clearAll = () => {
    if (!confirm('Effacer toute ta progression dans ce navigateur (chapitres, labs, défis, flashcards) ? Fais d\'abord une sauvegarde si tu veux la garder.')) return;
    for (const k of keys()) if (k !== 'atlas-theme') localStorage.removeItem(k);
    setTick((t) => t + 1);
    setMsg('Progression effacée.');
  };

  const totObs = labs.reduce((a, l) => a + l.nObs, 0), totCh = labs.reduce((a, l) => a + l.challenges.length, 0);
  const sum = (f: (x: (typeof s.perLab)[number]) => number) => s.perLab.reduce((a, x) => a + f(x), 0);
  const byTheme = Object.keys(themes).map((t) => [t, s.perLab.filter((l) => l.theme === t)] as const).filter(([, l]) => l.length);
  return (
    <div className="pg">
      <section className="pg-block">
        <h2>Le parcours</h2>
        <Bar value={s.done} total={chapters.length} label="Chapitres cochés comme faits" />
        <Bar value={s.seen} total={chapters.length} label="Chapitres ouverts sur ce site" />
        <p className="pg-next">
          {s.next ? <>Prochain chapitre du parcours : <a href={s.next.url}>{s.next.id} · {s.next.title}</a></> : 'Tous les chapitres sont cochés.'}
          {s.last && <><br />Dernier ouvert : <a href={s.last.url}>{s.last.id} · {s.last.title}</a></>}
        </p>
      </section>
      <section className="pg-block">
        <h2>Les labs</h2>
        <Bar value={sum((x) => +x.seen)} total={labs.length} label="Labs ouverts" />
        <Bar value={sum((x) => +x.predicted)} total={labs.length} label="Prédictions écrites" />
        <Bar value={sum((x) => x.obs)} total={totObs} label="Observations cochées" />
        <Bar value={sum((x) => x.ch)} total={totCh} label="Défis réussis" />
      </section>
      <section className="pg-block">
        <h2>Les flashcards</h2>
        <Bar value={s.cards} total={flashcardsTotal} label="Cartes déjà vues" />
        <Bar value={s.solid} total={flashcardsTotal} label="Cartes solides (prochaine révision dans 3 semaines ou plus)" />
        <p className="pg-next">{s.due ? <><b>{s.due}</b> carte{s.due > 1 ? 's' : ''} à revoir maintenant : <a href={revisionUrl}>réviser</a></> : s.cards ? 'Aucune carte à revoir pour l\'instant.' : <a href={revisionUrl}>Commencer les flashcards</a>}</p>
      </section>
      <section className="pg-block pg-wide">
        <h2>Lab par lab</h2>
        {byTheme.map(([t, list]) => (
          <details key={t} open={list.some((x) => x.seen)}>
            <summary><b>{themes[t]}</b> <span className="muted small">{list.filter((x) => x.seen).length} sur {list.length} ouverts</span></summary>
            <div className="table-wrap"><table className="small">
              <thead><tr><th>lab</th><th>prédiction</th><th>observations</th><th>défis</th></tr></thead>
              <tbody>{list.map((l) => (
                <tr key={l.slug} className={l.seen ? '' : 'pg-unseen'}>
                  <td><a href={l.url}>{l.title}</a></td>
                  <td>{l.predicted ? '✓' : '—'}</td>
                  <td>{l.obs} / {l.nObs}</td>
                  <td>{l.challenges.length ? `${l.ch} / ${l.challenges.length}` : ''}</td>
                </tr>
              ))}</tbody>
            </table></div>
          </details>
        ))}
      </section>
      <section className="pg-block pg-wide">
        <h2>Sauvegarder ou changer d'appareil</h2>
        <p>Tout reste dans ce navigateur, rien n'est envoyé. Pour passer sur un autre ordinateur ou garder une copie, télécharge une sauvegarde, puis importe-la sur l'autre appareil.</p>
        <div style={{ display: 'flex', gap: '.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="lab-btn primary" type="button" onClick={exportAll}>Télécharger une sauvegarde</button>
          <label className="lab-btn" style={{ cursor: 'pointer' }}>
            Importer une sauvegarde
            <input ref={file} type="file" accept="application/json,.json" style={{ display: 'none' }} onChange={(e) => importFile(e.target.files?.[0])} />
          </label>
          <button className="lab-btn" type="button" onClick={clearAll}>Tout effacer</button>
        </div>
        <p className="small" role="status" aria-live="polite">{msg}</p>
      </section>
    </div>
  );
}
