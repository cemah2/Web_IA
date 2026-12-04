import { useEffect, useRef, useState } from 'react';

type Hit = { url: string; title: string; excerpt: string };

/** ⌘K search over every page (Pagefind index built after `astro build`). */
export default function Search({ base }: { base: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [sel, setSel] = useState(0);
  const [state, setState] = useState<'idle' | 'loading' | 'missing'>('idle');
  const pf = useRef<any>(null);
  const input = useRef<HTMLInputElement>(null);
  const dlg = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(true); }
      if (e.key === '/' && !(e.target as HTMLElement)?.closest?.('input,textarea,select')) { e.preventDefault(); setOpen(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const d = dlg.current;
    if (!d) return;
    if (open && !d.open) { d.showModal(); setTimeout(() => input.current?.focus(), 10); }
    if (!open && d.open) d.close();
  }, [open]);

  function load() {
    // one shared promise: concurrent keystrokes wait for the same import
    if (!pf.current) {
      pf.current = (async () => {
        try {
          const mod = await import(/* @vite-ignore */ `${base}pagefind/pagefind.js`);
          await mod.options?.({ excerptLength: 22 });
          return mod;
        } catch { setState('missing'); return null; }
      })();
    }
    return pf.current;
  }

  useEffect(() => {
    let alive = true;
    if (!open || q.trim().length < 2) { setHits([]); return; }
    setState('loading');
    const timer = setTimeout(async () => {
      const p = await load();
      if (!p || !alive) return;
      const r = await p.search(q);
      if (!r || !alive) return;
      const data = await Promise.all(r.results.slice(0, 12).map((x: any) => x.data()));
      if (!alive) return;
      setHits(data.map((d: any) => ({ url: d.url, title: d.meta?.title ?? d.url, excerpt: d.excerpt })));
      setSel(0);
      setState('idle');
    }, 160);
    return () => { alive = false; clearTimeout(timer); };
  }, [q, open]);

  const go = (h?: Hit) => { if (h) window.location.href = h.url; };

  return (
    <>
      <button className="icon-btn" onClick={() => setOpen(true)} aria-label="Rechercher (Ctrl K)">
        <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.8"/><path d="m11 11 3.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
        <span className="search-label">Rechercher</span> <kbd>⌘K</kbd>
      </button>
      <dialog ref={dlg} className="search-dlg" onClose={() => setOpen(false)} onClick={(e) => { if (e.target === dlg.current) setOpen(false); }}>
        <div className="search-box">
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Une notion, un chapitre, un terme anglais…" aria-label="Rechercher"
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, hits.length - 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
              if (e.key === 'Enter') go(hits[sel]);
            }} />
          <ul className="search-hits" role="listbox">
            {state === 'missing' && <li className="muted small" style={{ padding: '1rem' }}>L'index de recherche est créé à la construction du site (npm run build).</li>}
            {q.trim().length >= 2 && state !== 'missing' && hits.length === 0 && state !== 'loading' && <li className="muted small" style={{ padding: '1rem' }}>Aucun résultat pour « {q} ». Essaie le terme anglais, ou un mot plus court.</li>}
            {hits.map((h, i) => (
              <li key={h.url} role="option" aria-selected={i === sel}>
                <a href={h.url} onMouseEnter={() => setSel(i)}>
                  <b>{h.title}</b>
                  <span dangerouslySetInnerHTML={{ __html: h.excerpt }} />
                </a>
              </li>
            ))}
          </ul>
          <p className="small muted search-foot">Entrée pour ouvrir, flèches pour choisir, Échap pour fermer.</p>
        </div>
      </dialog>
      <style>{`
        .search-dlg{width:min(680px,94vw);margin-top:9vh;padding:0;border:1px solid var(--rule-2);border-radius:12px;background:var(--paper);color:var(--ink);box-shadow:var(--shadow)}
        .search-dlg::backdrop{background:rgba(10,14,30,.55)}
        .search-box input{width:100%;font:inherit;font-size:1.15rem;padding:1rem 1.1rem;border:0;border-bottom:1px solid var(--rule);background:transparent;color:var(--ink);outline:none}
        .search-hits{list-style:none;margin:0;padding:.3rem;max-height:60vh;overflow:auto}
        .search-hits li a{display:block;padding:.6rem .75rem;border-radius:8px;text-decoration:none;color:var(--ink)}
        .search-hits li[aria-selected=true] a{background:var(--paper-2)}
        .search-hits li a b{display:block;font-weight:700}
        .search-hits li a span{display:block;font-size:.88rem;color:var(--ink-2)}
        .search-hits mark{background:color-mix(in srgb,var(--yellow) 40%,transparent);color:inherit}
        .search-foot{margin:0;padding:.5rem 1rem;border-top:1px solid var(--rule)}
      `}</style>
    </>
  );
}
