import { useRef, useState } from 'react';
import { Btn, Check, Controls, Legend, Readout, Seg, Select, Slider, Stage, fr, useCanvas, usePalette } from './ui';
import { useChallenge } from './challenge';
import { Plot, field, midTone, mixHex } from './plot';
import { getPyodide } from './pyodide';

type Model = 'svc' | 'knn' | 'rf' | 'logpoly';
const MODELS: Record<Model, { label: string; imp: string; make: string; step: string; a: [string, string, string]; b: [string, string, string] }> = {
  svc: { label: 'SVC à noyau RBF', imp: 'from sklearn.svm import SVC', make: 'SVC()', step: 'svc', a: ['C', '[0.01, 0.1, 1, 10, 100, 1000]', 'C'], b: ['gamma', '[0.01, 0.1, 1, 10, 100]', 'gamma'] },
  knn: { label: 'k plus proches voisins', imp: 'from sklearn.neighbors import KNeighborsClassifier', make: 'KNeighborsClassifier()', step: 'kneighborsclassifier', a: ['n_neighbors', '[1, 3, 5, 9, 15, 25, 45]', 'k'], b: ['weights', '["uniform", "distance"]', 'poids'] },
  rf: { label: 'forêt aléatoire', imp: 'from sklearn.ensemble import RandomForestClassifier', make: 'RandomForestClassifier(random_state=0)', step: 'randomforestclassifier', a: ['max_depth', '[1, 2, 4, 8, None]', 'profondeur'], b: ['n_estimators', '[10, 50]', 'arbres'] },
  logpoly: { label: 'régression logistique sur un polynôme', imp: 'from sklearn.linear_model import LogisticRegression\nfrom sklearn.preprocessing import PolynomialFeatures', make: 'LogisticRegression(max_iter=2000)', step: 'logisticregression', a: ['C', '[0.01, 0.1, 1, 10, 100]', 'C'], b: ['degree', '[1, 2, 3, 5, 7]', 'degré'] },
};
const DATA: Record<string, string> = {
  moons: 'X, y = make_moons(n_samples=300, noise=0.25, random_state=0)',
  circles: 'X, y = make_circles(n_samples=300, noise=0.12, factor=0.5, random_state=0)',
  xor: 'rng = np.random.default_rng(0)\nX = rng.uniform(-1, 1, size=(300, 2))\ny = (X[:, 0] * X[:, 1] > 0).astype(int)\nX += 0.12 * rng.normal(size=X.shape)',
};

function searchCode(m: Model, data: string, scale: boolean, wide: boolean, folds: number) {
  const M = MODELS[m];
  const steps = [scale ? 'StandardScaler()' : null, m === 'logpoly' ? 'PolynomialFeatures()' : null, M.make].filter(Boolean).join(', ');
  const bkey = m === 'logpoly' ? 'polynomialfeatures__degree' : `${M.step}__${M.b[0]}`;
  return `import numpy as np
from sklearn.datasets import make_moons, make_circles
from sklearn.model_selection import train_test_split, GridSearchCV, StratifiedKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
${M.imp}

${DATA[data]}
${wide ? 'X[:, 1] *= 100          # la 2e feature en centaines, la 1re en unités\n' : ''}X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.25, stratify=y, random_state=0)

pipe = make_pipeline(${steps})
grid = {"${M.step}__${M.a[0]}": ${M.a[1]},
        "${bkey}": ${M.b[1]}}
search = GridSearchCV(pipe, grid, cv=StratifiedKFold(${folds}, shuffle=True, random_state=0),
                      return_train_score=True)
search.fit(X_train, y_train)          # ${folds} folds × chaque combinaison, puis réentraîne le meilleur

print("meilleurs hyperparamètres :", search.best_params_)
print("score de validation croisée :", round(search.best_score_, 3))
print("score sur le test, une fois :", round(search.score(X_test, y_test), 3))`;
}
const COLLECT = (m: Model) => `
import json
from sklearn.base import clone
_A = list(grid.values())[0]; _B = list(grid.values())[1]
_res = search.cv_results_
_na, _nb = len(_A), len(_B)
def _mat(key):
    out = [[None] * _nb for _ in range(_na)]
    for i, p in enumerate(_res["params"]):
        a = _A.index(p[list(grid)[0]]); b = _B.index(p[list(grid)[1]])
        out[a][b] = float(_res[key][i])
    return out
_lo = X.min(0) - 0.25 * X.std(0); _hi = X.max(0) + 0.25 * X.std(0)
_gx, _gy = np.meshgrid(np.linspace(_lo[0], _hi[0], 70), np.linspace(_lo[1], _hi[1], 70))
_G = np.c_[_gx.ravel(), _gy.ravel()]
def _surface(model):
    if hasattr(model, "predict_proba"):
        return model.predict_proba(_G)[:, 1].round(3).tolist()
    return model.predict(_G).astype(float).tolist()
def _fit_cell(a, b):
    m = clone(pipe).set_params(**{list(grid)[0]: _A[a], list(grid)[1]: _B[b]}).fit(X_train, y_train)
    return {"surface": _surface(m), "train": float(m.score(X_train, y_train)), "test": float(m.score(X_test, y_test)), "a": a, "b": b}
_bp = search.best_params_
_best = (_A.index(_bp[list(grid)[0]]), _B.index(_bp[list(grid)[1]]))
json.dumps({"A": [str(v) for v in _A], "B": [str(v) for v in _B], "val": _mat("mean_test_score"), "tr": _mat("mean_train_score"),
            "std": _mat("std_test_score"), "best": _best, "box": [_lo.tolist(), _hi.tolist()],
            "Xtr": X_train.round(3).tolist(), "ytr": y_train.tolist(), "Xte": X_test.round(3).tolist(), "yte": y_test.tolist(),
            "cell": _fit_cell(*_best), "best_score": float(search.best_score_)})`;

const leakCode = (p: number, k: number) => `import numpy as np
from sklearn.feature_selection import SelectKBest, f_classif
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import cross_val_score
from sklearn.pipeline import make_pipeline

leaky, clean = [], []
for seed in range(10):
    rng = np.random.default_rng(seed)
    X = rng.normal(size=(100, ${p}))       # ${p} features de bruit pur
    y = rng.integers(0, 2, size=100)       # labels tirés au hasard : rien à apprendre

    # ❌ on choisit les ${k} « meilleures » features avec TOUTES les données, puis on valide
    X_sel = SelectKBest(f_classif, k=${k}).fit_transform(X, y)
    leaky.append(cross_val_score(LogisticRegression(), X_sel, y, cv=5).mean())

    # ✅ la sélection fait partie du pipeline : refaite sur chaque fold d'entraînement
    pipe = make_pipeline(SelectKBest(f_classif, k=${k}), LogisticRegression())
    clean.append(cross_val_score(pipe, X, y, cv=5).mean())

print("avec fuite :", np.round(leaky, 2))
print("sans fuite :", np.round(clean, 2))`;

type Result = { A: string[]; B: string[]; val: (number | null)[][]; tr: (number | null)[][]; std: (number | null)[][]; best: [number, number]; box: [number[], number[]]; Xtr: number[][]; ytr: number[]; Xte: number[][]; yte: number[]; cell: { surface: number[]; train: number; test: number; a: number; b: number }; best_score: number };

/** scikit-learn itself, in the browser (Pyodide): a pipeline, GridSearchCV, and the data-leakage trap. */
export default function SklearnLab() {
  const pal = usePalette();
  const py = useRef<any>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [status, setStatus] = useState('');
  const [tab, setTab] = useState<'grid' | 'leak'>('grid');
  const [model, setModel] = useState<Model>('svc');
  const [data, setData] = useState('moons');
  const [scale, setScale] = useState(true);
  const [wide, setWide] = useState(true);
  const [folds, setFolds] = useState(5);
  const [show, setShow] = useState<'val' | 'tr'>('val');
  const [res, setRes] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [ranCode, setRanCode] = useState('');
  const [out, setOut] = useState('');
  const [p, setP] = useState(5000);
  const [k, setK] = useState(20);
  const [leak, setLeak] = useState<{ leaky: number[]; clean: number[] } | null>(null);
  const geo = useRef<{ x0: number; y0: number; cw: number; ch: number } | null>(null);
  const code = tab === 'grid' ? searchCode(model, data, scale, wide, folds) : leakCode(p, k);
  const load = async () => {
    setState('loading');
    try { py.current = await getPyodide(['numpy', 'scikit-learn'], setStatus); setState('ready'); setStatus(''); }
    catch (e: any) { setState('error'); setStatus(String(e?.message ?? e)); }
  };
  const run = async () => {
    if (!py.current) return;
    setBusy(true); setOut('');
    let buf = '';
    py.current.setStdout({ batched: (s: string) => { buf += s + '\n'; } });
    py.current.setStderr({ batched: (s: string) => { buf += s + '\n'; } });
    const t0 = performance.now();
    try {
      if (tab === 'grid') {
        await py.current.runPythonAsync(code);
        const json = await py.current.runPythonAsync(COLLECT(model));
        setRes(JSON.parse(json)); setRanCode(code);
      } else {
        await py.current.runPythonAsync(code);
        const json = await py.current.runPythonAsync('import json\njson.dumps({"leaky": [float(v) for v in leaky], "clean": [float(v) for v in clean]})');
        setLeak(JSON.parse(json));
      }
      buf += `\n(${fr((performance.now() - t0) / 1000, 1)} s dans ton navigateur)`;
    } catch (e: any) { buf += String(e?.message ?? e); }
    setOut(buf); setBusy(false);
  };
  const pickCell = async (a: number, b: number) => {
    if (!py.current || !res || busy) return;
    setBusy(true);
    try { const json = await py.current.runPythonAsync(`json.dumps(_fit_cell(${a}, ${b}))`); setRes({ ...res, cell: JSON.parse(json) }); } catch { /* keep the previous cell */ }
    setBusy(false);
  };
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    if (tab === 'leak') {
      if (!leak) return;
      const pl = new Plot(ctx, W, H, pal, [-0.5, 9.5], [0, 1], [44, 14, 14, 32]);
      pl.axes({ xt: [], yt: [0, 0.25, 0.5, 0.75, 1], ylabel: 'accuracy de validation croisée' });
      pl.hline(0.5, pal.ink3, 1.2, [4, 4]);
      pl.text('hasard', 9.4, 0.5, pal.ink3, 'right', 'bottom', 11);
      pl.bars(leak.leaky.map((_, i) => i - 0.18), leak.leaky, 0.34, pal.bad, 0.85);
      pl.bars(leak.clean.map((_, i) => i + 0.18), leak.clean, 0.34, pal.good, 0.85);
      leak.leaky.forEach((_, i) => pl.text(`tirage ${i + 1}`, i, -0.03, pal.ink2, 'center', 'top', 10.5));
      return;
    }
    if (!res) return;
    const wideC = W > 700;
    const w1 = wideC ? W * 0.5 : W, h1 = wideC ? H : H * 0.5;
    const M = show === 'val' ? res.val : res.tr;
    const na = res.A.length, nb = res.B.length;
    const x0 = 64, y0 = 40, cw = Math.min(70, (w1 - x0 - 16) / nb), ch = Math.min(46, (h1 - y0 - 40) / na);
    geo.current = { x0, y0, cw, ch };
    const vals = M.flat().filter((v): v is number => v !== null);
    const lo = Math.min(...vals), hi = Math.max(...vals);
    ctx.font = '12px "Atkinson Hyperlegible Next", system-ui, sans-serif';
    for (let a = 0; a < na; a++) for (let b = 0; b < nb; b++) {
      const v = M[a][b];
      const t = v === null ? 0 : (v - lo) / (hi - lo || 1);
      const c = mixHex(midTone(pal), pal.blue, t);
      ctx.fillStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
      ctx.fillRect(x0 + b * cw + 1, y0 + a * ch + 1, cw - 2, ch - 2);
      ctx.fillStyle = t > 0.6 ? '#fff' : pal.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(v === null ? '—' : fr(v, 2), x0 + (b + 0.5) * cw, y0 + (a + 0.5) * ch);
      if (a === res.best[0] && b === res.best[1]) { ctx.strokeStyle = pal.orange; ctx.lineWidth = 3; ctx.strokeRect(x0 + b * cw + 2, y0 + a * ch + 2, cw - 4, ch - 4); }
      if (a === res.cell.a && b === res.cell.b) { ctx.strokeStyle = pal.ink; ctx.lineWidth = 2; ctx.setLineDash([4, 3]); ctx.strokeRect(x0 + b * cw + 5, y0 + a * ch + 5, cw - 10, ch - 10); ctx.setLineDash([]); }
    }
    ctx.fillStyle = pal.ink2;
    res.B.forEach((v, b) => { ctx.textAlign = 'center'; ctx.textBaseline = 'bottom'; ctx.fillText(v, x0 + (b + 0.5) * cw, y0 - 4); });
    res.A.forEach((v, a) => { ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText(v, x0 - 6, y0 + (a + 0.5) * ch); });
    ctx.textAlign = 'left'; ctx.textBaseline = 'top';
    ctx.fillText(`${MODELS[model].a[2]} ↓   ${MODELS[model].b[2]} →   (${show === 'val' ? 'score de validation' : 'score d\'entraînement'})`, 8, 6);
    // decision surface of the selected cell
    ctx.save();
    if (wideC) ctx.translate(w1, 0); else ctx.translate(0, h1);
    const W2 = wideC ? W - w1 : W, H2 = wideC ? H : H - h1;
    const [blo, bhi] = res.box;
    const pl = new Plot(ctx, W2, H2, pal, [blo[0], bhi[0]], [blo[1], bhi[1]], [46, 10, 12, 28]);
    const s = res.cell.surface;
    field(pl, (x, y) => {
      const i = Math.round(((x - blo[0]) / (bhi[0] - blo[0])) * 69), j = Math.round(((y - blo[1]) / (bhi[1] - blo[1])) * 69);
      return s[Math.max(0, Math.min(69, j)) * 70 + Math.max(0, Math.min(69, i))];
    }, pal.orange, pal.blue, midTone(pal), 70, 0.85);
    pl.axes({ grid: false, xlabel: 'x₁', ylabel: 'x₂' });
    res.Xtr.forEach(([x, y], i) => pl.dot(x, y, res.ytr[i] ? pal.blue : pal.orange, 3.5, pal.dark ? '#0006' : '#fff'));
    res.Xte.forEach(([x, y], i) => pl.dot(x, y, res.yte[i] ? pal.blue : pal.orange, 4, undefined, true));
    ctx.restore();
  }, [pal, res, leak, tab, show, model]);
  const click = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const g = geo.current; if (!g || !res || tab !== 'grid') return;
    const r = e.currentTarget.getBoundingClientRect();
    const b = Math.floor((e.clientX - r.left - g.x0) / g.cw), a = Math.floor((e.clientY - r.top - g.y0) / g.ch);
    if (a >= 0 && a < res.A.length && b >= 0 && b < res.B.length) pickCell(a, b);
  };
  const meanOf = (v: number[]) => v.reduce((s, x) => s + x, 0) / v.length;
  useChallenge('cercles', data === 'circles' && !!res && ranCode === code && res.best_score >= 0.97);
  useChallenge('fuite', !!leak && leak.leaky.reduce((s, x) => s + x, 0) / leak.leaky.length > 0.75);
  const stale = tab === 'grid' && !!res && ranCode !== code;
  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.8rem' }}>
        <Seg value={tab} onChange={(v) => { setTab(v); setOut(''); }} options={[['grid', 'Pipeline et GridSearchCV'], ['leak', 'La fuite de données']]} />
        <Stage height={440}
          overlay={state !== 'ready' ? 'Démarre Python pour lancer scikit-learn' : (tab === 'grid' ? !res : !leak) ? 'Clique « Exécuter » : le résultat s\'affiche ici' : undefined}>
          <canvas ref={ref} onClick={click} style={{ width: '100%', height: '100%', display: 'block', cursor: tab === 'grid' && res ? 'pointer' : undefined }} aria-label={tab === 'grid' ? 'Scores de la recherche sur grille et frontière du modèle choisi' : 'Accuracy avec et sans fuite de données'} />
        </Stage>
        <pre className="lab-stage" style={{ minHeight: 0, margin: 0, padding: '.9rem 1rem', background: 'var(--paper)', font: '13px/1.5 ui-monospace, Menlo, Consolas, monospace', whiteSpace: 'pre', overflowX: 'auto' }} aria-label="Le code Python exécuté">{code}</pre>
        {out && <pre className="readout" style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: '.85rem' }} aria-live="polite">{out}</pre>}
      </div>
      <Controls>
        {state === 'ready' ? <Btn primary onClick={run} disabled={busy}>{busy ? 'Calcul en cours…' : 'Exécuter ce code'}</Btn>
          : <Btn primary onClick={load} disabled={state === 'loading'}>{state === 'loading' ? status || 'Chargement…' : 'Démarrer Python et scikit-learn (≈ 30 Mo)'}</Btn>}
        {state === 'error' && <p className="small" style={{ color: 'var(--bad)' }}>Python n'a pas pu se charger depuis jsDelivr ({status}). Vérifie ta connexion, puis réessaie.</p>}
        {tab === 'grid' ? <>
          <Select label="Modèle" value={model} onChange={(v) => { setModel(v); setRes(null); }} options={Object.entries(MODELS).map(([v, m]) => [v, m.label] as [Model, string])} />
          <Seg label="Données" value={data} onChange={(v) => { setData(v); setRes(null); }} options={[['moons', 'lunes'], ['circles', 'cercles'], ['xor', 'XOR']]} />
          <Check label="2e feature en centaines (× 100)" checked={wide} onChange={(v) => { setWide(v); setRes(null); }} />
          <Check label="StandardScaler dans le pipeline" checked={scale} onChange={(v) => { setScale(v); setRes(null); }} />
          <Slider label="Folds de validation croisée" value={folds} min={2} max={10} step={1} onChange={(v) => setFolds(Math.round(v))} format={(v) => String(v)} />
          {res && <div className="ctl"><span className="lbl">Modèle à dessiner (comme un clic dans le tableau)</span>
            <div style={{ display: 'flex', gap: '.4rem', flexWrap: 'wrap' }}>
              <select className="inline" aria-label={MODELS[model].a[2]} value={res.cell.a} onChange={(e) => pickCell(+e.target.value, res.cell.b)}>{res.A.map((v, i) => <option key={i} value={i}>{MODELS[model].a[2]} = {v}</option>)}</select>
              <select className="inline" aria-label={MODELS[model].b[2]} value={res.cell.b} onChange={(e) => pickCell(res.cell.a, +e.target.value)}>{res.B.map((v, i) => <option key={i} value={i}>{MODELS[model].b[2]} = {v}</option>)}</select>
            </div></div>}
          {res && <Seg label="Tableau" value={show} onChange={setShow} options={[['val', 'validation'], ['tr', 'entraînement']]} />}
          {res && <Legend items={[[pal.orange, 'meilleure case (validation)'], [pal.ink, 'modèle dessiné', 'dash']]} />}
          {res && <Readout>
            meilleur score de validation : <b>{fr(res.best_score, 3)}</b><br />
            modèle dessiné : entraînement {fr(res.cell.train, 3)}, test <b>{fr(res.cell.test, 3)}</b><br />
            {stale ? 'Les réglages ont changé : exécute à nouveau.' : 'Clique une case du tableau pour dessiner ce modèle. Points pleins : entraînement ; points creux : test.'}
          </Readout>}
        </> : <>
          <Slider label="Features de bruit" value={p} min={100} max={10000} step={100} onChange={(v) => { setP(Math.round(v)); setLeak(null); }} format={(v) => String(v)} />
          <Slider label="Features gardées (k)" value={k} min={2} max={100} step={1} onChange={(v) => { setK(Math.round(v)); setLeak(null); }} format={(v) => String(v)} />
          <Legend items={[[pal.bad, 'sélection avant la validation (fuite)'], [pal.good, 'sélection dans le pipeline']]} />
          {leak && <Readout>
            avec fuite : <b>{fr(meanOf(leak.leaky), 2)}</b> en moyenne ; sans fuite : <b>{fr(meanOf(leak.clean), 2)}</b><br />
            Les labels sont tirés au hasard : la vraie accuracy est 0,5. La sélection a regardé les labels des folds de validation.
          </Readout>}
        </>}
      </Controls>
    </div>
  );
}
