import { useEffect, useMemo, useRef, useState } from 'react';
import { fsrs, generatorParameters, createEmptyCard, Rating, type Card, type Grade } from 'ts-fsrs';
import renderMathInElement from 'katex/contrib/auto-render';

type FC = { id: string; ch: string; front: string; back: string; tags: string };
type Meta = { key: string; id: string; title: string; repo: 'ia' | 'maths'; part: string; rank?: number };

const KEY = 'atlas-fsrs';
const load = (): Record<string, Card> => {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    for (const k of Object.keys(raw)) { raw[k].due = new Date(raw[k].due); if (raw[k].last_review) raw[k].last_review = new Date(raw[k].last_review); }
    return raw;
  } catch { return {}; }
};
const save = (s: Record<string, Card>) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* quota */ } };
const f = fsrs(generatorParameters({ enable_fuzz: true, request_retention: 0.9 }));
const LABELS: [Grade, string, string][] = [[Rating.Again, 'À revoir', '1'], [Rating.Hard, 'Difficile', '2'], [Rating.Good, 'Bien', '3'], [Rating.Easy, 'Facile', '4']];

function fmtDelay(d: Date, now: Date) {
  const m = (d.getTime() - now.getTime()) / 60000;
  if (m < 60) return `${Math.max(1, Math.round(m))} min`;
  if (m < 1440) return `${Math.round(m / 60)} h`;
  const days = m / 1440;
  return days < 31 ? `${Math.round(days)} j` : `${Math.round(days / 30)} mois`;
}

function Math_({ html, className }: { html: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    ref.current.innerHTML = html;
    renderMathInElement(ref.current, {
      delimiters: [{ left: '\\(', right: '\\)', display: false }, { left: '\\[', right: '\\]', display: true }, { left: '$$', right: '$$', display: true }, { left: '$', right: '$', display: false }],
      throwOnError: false,
    });
  }, [html]);
  return <div ref={ref} className={className} />;
}

export default function Flashcards({ chapters, base }: { chapters: Meta[]; base: string }) {
  const [cards, setCards] = useState<FC[] | null>(null);
  const [state, setState] = useState<Record<string, Card>>({});
  const [deck, setDeck] = useState('all');
  const [mode, setMode] = useState<'review' | 'browse'>('review');
  const [newPerDay, setNewPerDay] = useState(20);
  const [shown, setShown] = useState(false);
  const [idx, setIdx] = useState(0);
  const [tick, setTick] = useState(0);
  const chMeta = useMemo(() => new Map(chapters.map((c) => [c.key, c])), [chapters]);

  useEffect(() => {
    fetch(`${base}data/flashcards.json`).then((r) => r.json()).then(setCards);
    setState(load());
    const d = new URLSearchParams(location.search).get('deck');
    if (d) setDeck(d);
  }, []);

  const inDeck = (c: FC) => {
    if (deck === 'all') return true;
    const m = chMeta.get(c.ch);
    if (!m) return false;
    if (deck === 'ia' || deck === 'maths') return m.repo === deck;
    if (deck.startsWith('part:')) { const [, repo, part] = deck.split(':'); return m.repo === repo && m.part === part; }
    return c.ch === deck;
  };
  const now = new Date();
  const pool = useMemo(() => (cards ?? []).filter(inDeck).sort((a, b) => (chMeta.get(a.ch)?.rank ?? 999) - (chMeta.get(b.ch)?.rank ?? 999)), [cards, deck]);
  const seenToday = Object.values(state).filter((c) => c.last_review && new Date(c.last_review).toDateString() === now.toDateString() && c.reps === 1).length;
  const queue = useMemo(() => {
    if (mode === 'browse') return pool;
    const due = pool.filter((c) => state[c.id] && state[c.id].due <= now).sort((a, b) => +state[a.id].due - +state[b.id].due);
    const fresh = pool.filter((c) => !state[c.id]).slice(0, Math.max(0, newPerDay - seenToday));
    return [...due, ...fresh];
  }, [pool, state, mode, newPerDay, tick]);
  const card = mode === 'browse' ? queue[idx % Math.max(1, queue.length)] : queue[0];
  const stats = {
    due: pool.filter((c) => state[c.id] && state[c.id].due <= now).length,
    fresh: pool.filter((c) => !state[c.id]).length,
    learned: pool.filter((c) => state[c.id]).length,
  };

  const preview = card ? f.repeat(state[card.id] ?? createEmptyCard(now), now) : null;
  const grade = (g: Grade) => {
    if (!card) return;
    const cur = state[card.id] ?? createEmptyCard(new Date());
    const next = f.next(cur, new Date(), g).card;
    const s = { ...state, [card.id]: next };
    setState(s); save(s); setShown(false); setTick((t) => t + 1);
  };

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input,select,textarea')) return;
      if (e.key === ' ' && !shown) { e.preventDefault(); setShown(true); return; }
      if (shown && mode === 'review' && ['1', '2', '3', '4'].includes(e.key)) grade(Number(e.key) as Grade);
      if (mode === 'browse' && e.key === 'ArrowRight') { setIdx((i) => i + 1); setShown(false); }
      if (mode === 'browse' && e.key === 'ArrowLeft') { setIdx((i) => Math.max(0, i - 1)); setShown(false); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });

  const exportState = () => {
    const blob = new Blob([JSON.stringify(state)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'atlas-flashcards.json'; a.click();
  };
  const importState = (file?: File) => {
    if (!file) return;
    file.text().then((t) => { try { localStorage.setItem(KEY, t); setState(load()); } catch { alert('Fichier illisible.'); } });
  };

  if (!cards) return <p className="muted">Chargement des cartes…</p>;
  const m = card ? chMeta.get(card.ch) : undefined;
  const parts = [...new Set(chapters.map((c) => `${c.repo}:${c.part}`))];

  return (
    <div className="fc">
      <div className="fc-bar">
        <label>Paquet{' '}
          <select value={deck} onChange={(e) => { setDeck(e.target.value); setIdx(0); setShown(false); }}>
            <option value="all">Les deux dépôts ({cards.length})</option>
            <option value="maths">workbookMaths</option>
            <option value="ia">workbookIA</option>
            <optgroup label="Par partie">{parts.map((p) => { const [r, pt] = p.split(':'); return <option key={p} value={`part:${p}`}>{r === 'ia' ? 'IA' : 'Maths'}, partie {pt}</option>; })}</optgroup>
            <optgroup label="Par chapitre">{chapters.map((c) => <option key={c.key} value={c.key}>{c.repo === 'ia' ? 'IA' : 'Maths'} {c.id} · {c.title}</option>)}</optgroup>
          </select>
        </label>
        <div className="seg" role="group">
          <button type="button" aria-pressed={mode === 'review'} onClick={() => { setMode('review'); setShown(false); }}>Révision espacée</button>
          <button type="button" aria-pressed={mode === 'browse'} onClick={() => { setMode('browse'); setShown(false); }}>Parcourir</button>
        </div>
        <span className="muted small num">{stats.due} à revoir · {stats.fresh} nouvelles · {stats.learned} vues</span>
      </div>

      {card ? (
        <div className="fc-card">
          <div className="fc-meta small muted">{m ? <><span className={`dot ${m.repo}`}></span> {m.id} · {m.title}</> : card.ch}{mode === 'browse' && <> · carte {(idx % queue.length) + 1} sur {queue.length}</>}</div>
          <Math_ html={card.front} className="fc-front" />
          {shown ? <Math_ html={card.back} className="fc-back" /> : (
            <button className="btn btn-primary" onClick={() => setShown(true)}>Montrer la réponse <kbd>espace</kbd></button>
          )}
          {shown && mode === 'review' && preview && (
            <div className="fc-grades">
              {LABELS.map(([g, l, k]) => (
                <button key={g} onClick={() => grade(g)} className={`g${g}`}>
                  <b>{l}</b><span>{fmtDelay((preview as any)[g].card.due, now)}</span><kbd>{k}</kbd>
                </button>
              ))}
            </div>
          )}
          {mode === 'browse' && (
            <div className="btn-row">
              <button className="btn btn-ghost" onClick={() => { setIdx((i) => Math.max(0, i - 1)); setShown(false); }}>Précédente</button>
              <button className="btn btn-ghost" onClick={() => { setIdx((i) => i + 1); setShown(false); }}>Suivante</button>
            </div>
          )}
        </div>
      ) : (
        <div className="fc-card fc-empty">
          <p><b>Rien à revoir pour l'instant dans ce paquet.</b></p>
          <p className="muted">Reviens plus tard, augmente le nombre de nouvelles cartes par jour, ou passe en mode « Parcourir ».</p>
        </div>
      )}

      <details className="fc-opts">
        <summary>Réglages et sauvegarde</summary>
        <label className="small">Nouvelles cartes par jour{' '}
          <input type="number" min={0} max={200} value={newPerDay} onChange={(e) => setNewPerDay(Number(e.target.value) || 0)} style={{ width: '5rem' }} />
        </label>
        <p className="small muted">L'ordonnancement suit l'algorithme FSRS (rétention visée : 90 %). Ta progression est enregistrée dans ce navigateur ; exporte-la pour la garder ou la passer sur un autre appareil.</p>
        <div className="btn-row">
          <button className="btn btn-ghost" onClick={exportState}>Exporter ma progression</button>
          <label className="btn btn-ghost">Importer…<input type="file" accept="application/json" hidden onChange={(e) => importState(e.target.files?.[0])} /></label>
        </div>
      </details>
      <style>{`
        .fc-bar{display:flex;flex-wrap:wrap;gap:1rem;align-items:center;margin:1.5rem 0}
        .fc-bar select{font:inherit;max-width:24rem;padding:.35rem .5rem;border-radius:6px;border:1px solid var(--rule-2);background:var(--paper);color:var(--ink)}
        .fc-card{border:1px solid var(--rule-2);border-left:3px solid var(--margin);border-radius:8px;padding:1.6rem 1.8rem;min-height:18rem;background:var(--paper);box-shadow:var(--shadow);max-width:52rem}
        .fc-front{font-family:var(--serif);font-size:1.45rem;line-height:1.35;margin:.6rem 0 1.4rem}
        .fc-back{font-size:1.08rem;border-top:1px dashed var(--rule-2);padding-top:1rem;margin-bottom:1rem}
        .fc-grades{display:grid;grid-template-columns:repeat(4,1fr);gap:.5rem;margin-top:1rem}
        .fc-grades button{font:inherit;display:flex;flex-direction:column;align-items:center;gap:.15rem;padding:.6rem .4rem;border-radius:8px;border:1px solid var(--rule-2);background:var(--paper);color:var(--ink);cursor:pointer}
        .fc-grades button:hover{background:var(--paper-2)}
        .fc-grades span{font-size:.82rem;color:var(--ink-2)}
        .fc-grades .g1 b{color:var(--bad)} .fc-grades .g4 b{color:var(--good)}
        .fc-opts{margin-top:2rem;max-width:52rem}
        @media(max-width:600px){.fc-grades{grid-template-columns:1fr 1fr}.fc-card{padding:1.1rem}}
      `}</style>
    </div>
  );
}
