import { useEffect, useRef, useState } from 'react';
import { Btn, Controls, Readout, usePalette } from './ui';
import { base } from './pre';
// @ts-ignore no types bundled
import initSqlJs from 'sql.js';
// @ts-ignore vite asset
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';

const PRESETS: [string, string][] = [
  ['Un premier regard', 'SELECT *\nFROM penguins\nLIMIT 10;'],
  ['Compter par groupe', 'SELECT species, island, COUNT(*) AS n,\n       ROUND(AVG(body_mass_g)) AS masse_moyenne\nFROM penguins\nGROUP BY species, island\nORDER BY n DESC;'],
  ['Les valeurs manquantes', "SELECT COUNT(*) AS lignes,\n       SUM(sex IS NULL) AS sexe_manquant,\n       SUM(body_mass_g IS NULL) AS masse_manquante\nFROM penguins;"],
  ['Une jointure', "SELECT p.category,\n       COUNT(*) AS commandes,\n       ROUND(SUM(o.quantity * o.unit_price), 2) AS chiffre\nFROM orders AS o\nJOIN products AS p USING (product_id)\nWHERE o.status = 'paid'\nGROUP BY p.category\nORDER BY chiffre DESC;"],
  ['Par mois', "SELECT strftime('%Y-%m', ordered_at) AS mois,\n       COUNT(*) AS commandes,\n       ROUND(AVG(quantity * unit_price), 2) AS panier_moyen\nFROM orders\nGROUP BY mois\nORDER BY mois;"],
  ['Fonction fenêtre', "SELECT customer_id, ordered_at,\n       ROW_NUMBER() OVER (PARTITION BY customer_id ORDER BY ordered_at) AS rang\nFROM orders\nWHERE customer_id <= 3\nORDER BY customer_id, rang;"],
  ['Une CTE', "WITH premieres AS (\n  SELECT customer_id, MIN(ordered_at) AS premiere\n  FROM orders GROUP BY customer_id\n)\nSELECT c.channel, COUNT(*) AS clients,\n       ROUND(AVG(julianday(premiere) - julianday(c.signup_date)), 1) AS jours_avant_achat\nFROM premieres JOIN customers AS c USING (customer_id)\nGROUP BY c.channel;"],
  ['Du texte', "SELECT book, COUNT(*) AS lignes,\n       SUM(text LIKE '%Holmes%') AS holmes,\n       SUM(text LIKE '%Fogg%') AS fogg\nFROM lines\nGROUP BY book;"],
];

/** The SQLite database of chapter B10, queried in the browser with sql.js (SQLite compiled to WebAssembly). */
export default function SQL() {
  usePalette();
  const db = useRef<any>(null);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState('');
  const [q, setQ] = useState(PRESETS[1][1]);
  const [res, setRes] = useState<{ columns: string[]; values: any[][] }[]>([]);
  const [ms, setMs] = useState(0);
  const [schema, setSchema] = useState<{ name: string; cols: string[]; n: number }[]>([]);
  useEffect(() => {
    (async () => {
      try {
        const SQLm = await initSqlJs({ locateFile: () => wasmUrl });
        const buf = await (await fetch(`${base()}wb/ia/sql/workbook.sqlite`)).arrayBuffer();
        db.current = new SQLm.Database(new Uint8Array(buf));
        const tables = db.current.exec("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")[0]?.values.map((v: any[]) => v[0]) ?? [];
        setSchema(tables.map((t: string) => ({ name: t, cols: db.current.exec(`PRAGMA table_info(${t})`)[0].values.map((v: any[]) => v[1]), n: db.current.exec(`SELECT COUNT(*) FROM ${t}`)[0].values[0][0] })));
        setReady(true);
        run(PRESETS[1][1]);
      } catch (e: any) { setErr(String(e?.message ?? e)); }
    })();
  }, []);
  const run = (sql = q) => {
    if (!db.current) return;
    const t0 = performance.now();
    try { setRes(db.current.exec(sql)); setErr(''); } catch (e: any) { setRes([]); setErr(String(e?.message ?? e)); }
    setMs(performance.now() - t0);
  };
  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.8rem' }}>
        <div className="lab-stage" style={{ minHeight: 0, background: 'var(--paper)' }}>
          <textarea value={q} onChange={(e) => setQ(e.target.value)} spellCheck={false} aria-label="Requête SQL"
            onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } }}
            style={{ width: '100%', minHeight: '11rem', border: 0, padding: '1rem', font: '14px/1.5 ui-monospace, Menlo, Consolas, monospace', background: 'transparent', color: 'var(--ink)', resize: 'vertical', outline: 'none' }} />
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '.5rem 1rem', borderTop: '1px solid var(--rule)' }}>
            <Btn primary onClick={() => run()} disabled={!ready}>Exécuter</Btn>
            <span className="small muted">Ctrl + Entrée · {ready ? `${res[0]?.values.length ?? 0} lignes en ${ms.toFixed(1).replace('.', ',')} ms` : 'chargement de la base…'}</span>
          </div>
        </div>
        {err && <div className="readout" style={{ borderColor: 'var(--bad)', color: 'var(--bad)' }} role="alert">{err}</div>}
        {res.map((r, k) => (
          <div key={k} className="lab-stage" style={{ minHeight: 0, maxHeight: 420, overflow: 'auto', background: 'var(--paper)' }}>
            <table className="small num">
              <thead style={{ position: 'sticky', top: 0, background: 'var(--paper-2)' }}><tr>{r.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
              <tbody>{r.values.slice(0, 300).map((row, i) => <tr key={i}>{row.map((v, j) => <td key={j}>{v === null ? <span className="muted">NULL</span> : String(v)}</td>)}</tr>)}</tbody>
            </table>
            {r.values.length > 300 && <p className="small muted" style={{ padding: '.5rem 1rem' }}>300 premières lignes sur {r.values.length}.</p>}
          </div>
        ))}
      </div>
      <Controls>
        <h3>Exemples de requêtes</h3>
        <div className="seg">{PRESETS.map(([l, sql]) => <button key={l} onClick={() => { setQ(sql); run(sql); }}>{l}</button>)}</div>
        <h3>Les tables</h3>
        {schema.map((t) => (
          <details key={t.name}>
            <summary><code>{t.name}</code> <span className="muted small">{t.n} lignes</span></summary>
            <p className="small" style={{ margin: '.3rem 0 .6rem' }}>{t.cols.map((c) => <code key={c} style={{ marginRight: 4 }}>{c}</code>)}</p>
          </details>
        ))}
        <Readout>La base du chapitre B10 de workbookIA, chargée en entier dans ton navigateur : tu peux tout essayer, y compris <code>DELETE</code>. Recharge la page pour repartir de zéro.</Readout>
      </Controls>
    </div>
  );
}
