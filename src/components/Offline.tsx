import { useEffect, useRef, useState } from 'react';

type Entry = [path: string, hash: string, size: number];
type Pack = { version: string; date: string; base: string; groups: Record<string, { bytes: number; files: Entry[] }> };
type Stored = { version: string; date: string; groups: string[]; files: Record<string, string> };
type Props = { base: string; labsNeedingNetwork: { title: string; url: string; what: string }[] };

const META = 'atlas-meta';
const STORED_KEY = 'pack.json';
const mo = (n: number) => `${(n / 1048576).toLocaleString('fr-FR', { maximumFractionDigits: n < 10485760 ? 1 : 0 })} Mo`;
const day = (iso: string) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const cacheFor = (path: string) => (path.startsWith('_astro/') ? 'atlas-assets' : path === '' || path.endsWith('/') ? 'atlas-pages' : 'atlas-data');

async function readStored(base: string): Promise<Stored | null> {
  try {
    const res = await (await caches.open(META)).match(base + STORED_KEY);
    return res ? await res.json() : null;
  } catch { return null; }
}
async function writeStored(base: string, s: Stored) {
  const c = await caches.open(META);
  await c.put(base + STORED_KEY, new Response(JSON.stringify(s), { headers: { 'content-type': 'application/json' } }));
}

/** « Hors ligne » : what is saved in this browser, a full copy to download, the app to install. */
export default function Offline({ base, labsNeedingNetwork }: Props) {
  const [sw, setSw] = useState<'absent' | 'loading' | 'ready' | 'unsupported'>('loading');
  const [pack, setPack] = useState<Pack | null>(null);
  const [packError, setPackError] = useState('');
  const [stored, setStored] = useState<Stored | null>(null);
  const [pages, setPages] = useState(0);
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null>(null);
  const [figures, setFigures] = useState(false);
  const [busy, setBusy] = useState<{ done: number; total: number; bytes: number; totalBytes: number } | null>(null);
  const [msg, setMsg] = useState('');
  const [installable, setInstallable] = useState(false);
  const [standalone, setStandalone] = useState(false);
  const stop = useRef<AbortController | null>(null);

  const refresh = async () => {
    if (!('caches' in window)) return;
    setStored(await readStored(base));
    try { setPages((await (await caches.open('atlas-pages')).keys()).length); } catch { setPages(0); }
    try { const e = await navigator.storage?.estimate?.(); if (e) setStorage({ usage: e.usage ?? 0, quota: e.quota ?? 0 }); } catch { /* no estimate */ }
  };

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('caches' in window)) { setSw('unsupported'); return; }
    navigator.serviceWorker.getRegistration(base).then((r) => setSw(r ? 'ready' : 'absent'));
    navigator.serviceWorker.ready.then(() => { setSw('ready'); refresh(); });
    fetch(base + 'offline-pack.json', { cache: 'no-cache', headers: { 'x-atlas-pack': '1' } })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then(setPack)
      .catch(() => setPackError('La liste des fichiers n\'a pas pu être chargée : il faut être en ligne pour télécharger ou mettre à jour la copie.'));
    refresh();
    setStandalone(matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true);
    const onInstallable = () => setInstallable(true);
    if ((window as any).__atlasInstall) setInstallable(true);
    window.addEventListener('atlas-installable', onInstallable);
    const onInstalled = () => { setInstallable(false); setMsg('L\'Atlas est installé.'); };
    window.addEventListener('appinstalled', onInstalled);
    return () => { window.removeEventListener('atlas-installable', onInstallable); window.removeEventListener('appinstalled', onInstalled); };
  }, []);

  useEffect(() => { if (stored?.groups.includes('figures')) setFigures(true); }, [stored]);

  const wanted = (p: Pack, withFigures: boolean): Entry[] => [...p.groups.base.files, ...(withFigures && p.groups.figures ? p.groups.figures.files : [])];
  const plan = (() => {
    if (!pack) return null;
    const want = wanted(pack, figures);
    const have = stored?.files ?? {};
    const get = want.filter(([path, hash]) => have[path] !== hash);
    const keep = new Set(want.map(([p]) => p));
    const drop = Object.keys(have).filter((p) => !keep.has(p));
    return { want, get, drop, bytes: get.reduce((a, [, , s]) => a + s, 0), total: want.reduce((a, [, , s]) => a + s, 0) };
  })();

  const download = async () => {
    if (!pack || !plan) return;
    setMsg('');
    try { await navigator.storage?.persist?.(); } catch { /* the browser decides */ }
    const ctrl = new AbortController();
    stop.current = ctrl;
    const files: Record<string, string> = { ...(stored?.files ?? {}) };
    for (const p of plan.drop) delete files[p];
    const groups = figures ? ['base', 'figures'] : ['base'];
    const save = () => writeStored(base, { version: stored?.version ?? '', date: stored?.date ?? pack.date, groups, files });
    let done = 0, bytes = 0, failed = 0;
    setBusy({ done, total: plan.get.length, bytes, totalBytes: plan.bytes });
    const queue = [...plan.get];
    const caches_: Record<string, Cache> = {};
    for (const n of ['atlas-pages', 'atlas-assets', 'atlas-data']) caches_[n] = await caches.open(n);
    const worker = async () => {
      while (queue.length && !ctrl.signal.aborted) {
        const [path, hash, size] = queue.shift()!;
        try {
          const res = await fetch(base + path, { cache: 'no-cache', headers: { 'x-atlas-pack': '1' }, signal: ctrl.signal });
          if (!res.ok) throw new Error(String(res.status));
          await caches_[cacheFor(path)].put(location.origin + base + path, res);
          files[path] = hash;
        } catch {
          if (ctrl.signal.aborted) return;
          failed++;
        }
        done++; bytes += size;
        if (done % 40 === 0) { await save(); setBusy({ done, total: plan.get.length, bytes, totalBytes: plan.bytes }); }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    // Files that left the site: removed from the copy.
    for (const p of plan.drop) { try { await caches_[cacheFor(p)].delete(location.origin + base + p); } catch { /* already gone */ } }
    const complete = !ctrl.signal.aborted && failed === 0;
    await writeStored(base, { version: complete ? pack.version : stored?.version ?? '', date: complete ? pack.date : stored?.date ?? pack.date, groups, files });
    setBusy(null);
    stop.current = null;
    setMsg(ctrl.signal.aborted ? 'Téléchargement arrêté. Ce qui est déjà téléchargé est gardé ; le bouton reprend où il s\'est arrêté.'
      : failed ? `${failed} fichier${failed > 1 ? 's' : ''} n'${failed > 1 ? 'ont' : 'a'} pas pu être téléchargé${failed > 1 ? 's' : ''}. Relance le téléchargement pour les récupérer.`
      : 'La copie hors ligne est complète.');
    refresh();
  };

  const removeAll = async () => {
    if (!confirm('Supprimer toutes les copies hors ligne de l\'Atlas dans ce navigateur ? Ta progression n\'est pas touchée.')) return;
    for (const k of await caches.keys()) if (k.startsWith('atlas-')) await caches.delete(k);
    setMsg('Les copies hors ligne sont supprimées. Les pages que tu ouvriras seront de nouveau gardées.');
    refresh();
  };

  const install = async () => {
    const ev = (window as any).__atlasInstall;
    if (!ev) return;
    try { await ev.prompt(); const r = await ev.userChoice; if (r?.outcome === 'accepted') setInstallable(false); } catch { setInstallable(false); }
    (window as any).__atlasInstall = null;
  };

  const upToDate = !!(pack && stored && stored.version === pack.version && plan && plan.get.length === 0 && plan.drop.length === 0);
  const partial = !!(stored && Object.keys(stored.files).length && !upToDate);

  if (sw === 'unsupported') {
    return <div className="off-block"><p>Ce navigateur ne permet pas de garder le site hors ligne. Les navigateurs récents (Chrome, Edge, Firefox, Safari) le permettent.</p></div>;
  }

  return (
    <div className="off">
      <section className="off-block" aria-labelledby="off-now">
        <h2 id="off-now">Ce qui est déjà gardé</h2>
        <p>
          {sw === 'ready'
            ? <>Chaque page que tu ouvres est gardée dans ce navigateur. {pages > 0 ? <>Il y en a <b>{pages}</b> pour l'instant : sans connexion, elles s'ouvrent quand même.</> : <>Aucune pour l'instant.</>}</>
            : sw === 'absent' ? <>La mise hors ligne n'est pas encore active. Recharge la page une fois pour l'activer.</>
            : <>Vérification…</>}
        </p>
        {storage && storage.usage > 0 && (
          <p className="small muted">Espace utilisé par le site dans ce navigateur : {mo(storage.usage)}{storage.quota ? <>, sur {mo(storage.quota)} disponibles</> : null}.</p>
        )}
      </section>

      <section className="off-block" aria-labelledby="off-all">
        <h2 id="off-all">Tout le site, d'un coup</h2>
        <p>Pour réviser dans le train ou sans réseau : toutes les pages, les labs, les flashcards et la recherche, téléchargés maintenant.</p>
        {packError && <p className="off-warn">{packError}</p>}
        {pack && plan && (
          <>
            <label className="off-check">
              <input type="checkbox" checked={figures} disabled={!!busy} onChange={(e) => setFigures(e.target.checked)} />
              <span>Avec les figures et les affiches des chapitres (+ {mo(pack.groups.figures?.bytes ?? 0)})</span>
            </label>
            <p className="off-state" aria-live="polite">
              {upToDate ? <>La copie du {day(pack.date)} est complète et à jour ({mo(plan.total)}).</>
                : partial ? <>Une copie existe{stored?.date ? <> (version du {day(stored.date)})</> : null}. Il reste {plan.get.length} fichier{plan.get.length > 1 ? 's' : ''} à télécharger ({mo(plan.bytes)}){plan.drop.length ? <> et {plan.drop.length} à retirer</> : null}.</>
                : <>Taille à télécharger : {mo(plan.bytes)}.</>}
            </p>
            {busy ? (
              <div className="off-progress">
                <div className="pg-track" role="progressbar" aria-valuemin={0} aria-valuemax={busy.total} aria-valuenow={busy.done} aria-label="Téléchargement de la copie hors ligne">
                  <i style={{ width: `${busy.total ? (100 * busy.done) / busy.total : 100}%` }} />
                </div>
                <p className="small">{busy.done} fichiers sur {busy.total} · {mo(busy.bytes)} sur {mo(busy.totalBytes)}</p>
                <button className="btn btn-ghost" onClick={() => stop.current?.abort()}>Arrêter le téléchargement</button>
              </div>
            ) : (
              <div className="btn-row">
                {!upToDate && (
                  <button className="btn btn-primary" onClick={download} disabled={sw !== 'ready'}>
                    {partial ? 'Mettre à jour la copie' : 'Télécharger tout le site'}
                  </button>
                )}
                {(pages > 0 || stored) && <button className="btn btn-ghost" onClick={removeAll}>Supprimer les copies hors ligne</button>}
              </div>
            )}
          </>
        )}
        {msg && <p className="off-msg" role="status">{msg}</p>}
      </section>

      <section className="off-block" aria-labelledby="off-app">
        <h2 id="off-app">L'Atlas comme une application</h2>
        {standalone ? <p>L'Atlas est ouvert comme une application.</p> : (
          <>
            <p>Installé, l'Atlas s'ouvre depuis l'écran d'accueil ou le menu des applications, dans sa propre fenêtre.</p>
            {installable ? (
              <div className="btn-row"><button className="btn btn-primary" onClick={install}>Installer l'Atlas</button></div>
            ) : (
              <ul className="off-list">
                <li>Chrome ou Edge sur ordinateur : l'icône d'installation au bout de la barre d'adresse.</li>
                <li>Android : menu ⋮ de Chrome, puis « Ajouter à l'écran d'accueil ».</li>
                <li>iPhone et iPad : bouton Partager de Safari, puis « Sur l'écran d'accueil ».</li>
                <li>Firefox sur ordinateur n'installe pas d'application, mais la copie hors ligne y fonctionne.</li>
              </ul>
            )}
          </>
        )}
      </section>

      <section className="off-block" aria-labelledby="off-limits">
        <h2 id="off-limits">Ce qui demande une connexion</h2>
        <ul className="off-list">
          {labsNeedingNetwork.map((l) => <li key={l.url}><a href={l.url}>{l.title}</a> : {l.what}</li>)}
          <li>Les liens vers GitHub et Colab, qui mènent au cours complet et aux notebooks.</li>
        </ul>
        <p className="small muted">Ta progression (chapitres vus, labs, défis, flashcards) est gardée à part : supprimer les copies hors ligne ne l'efface pas.</p>
      </section>
    </div>
  );
}
