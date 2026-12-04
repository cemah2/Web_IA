import { useRef, useState } from 'react';
import { Btn, Controls, Readout, usePalette } from './ui';

const VERSION = '314.0.8';
const SNIPPETS: [string, string][] = [
  ['Softmax stable', `import numpy as np

def softmax(z):
    z = z - z.max(axis=-1, keepdims=True)   # stabilité numérique
    e = np.exp(z)
    return e / e.sum(axis=-1, keepdims=True)

z = np.array([2.0, 1.0, 0.1, 1000.0])
print(softmax(z))
print("somme :", softmax(z).sum())`],
  ['Vérifier un gradient', `import numpy as np
rng = np.random.default_rng(0)

def loss(w, X, y):
    return 0.5 * np.mean((X @ w - y) ** 2)

def grad(w, X, y):
    return X.T @ (X @ w - y) / len(y)

X, y = rng.normal(size=(50, 3)), rng.normal(size=50)
w = rng.normal(size=3)
num = np.array([(loss(w + h, X, y) - loss(w - h, X, y)) / 2e-5
                for h in 1e-5 * np.eye(3)])
print("analytique :", grad(w, X, y))
print("numérique  :", num)
print("écart relatif :", np.linalg.norm(num - grad(w, X, y)) / np.linalg.norm(num))`],
  ['Moindres carrés', `import numpy as np
rng = np.random.default_rng(1)
x = rng.uniform(-1, 1, 30)
y = 2 * x - 0.5 + 0.2 * rng.normal(size=30)
X = np.column_stack([np.ones_like(x), x])
w = np.linalg.solve(X.T @ X, X.T @ y)      # équations normales
print("w =", w.round(3))
r = y - X @ w
print("Xᵀr ≈ 0 :", (X.T @ r).round(10))`],
  ["SVD d'une matrice", `import numpy as np
A = np.array([[3., 1., 1.], [-1., 3., 1.]])
U, S, Vt = np.linalg.svd(A, full_matrices=False)
print("valeurs singulières :", S.round(4))
print("reconstruction :\\n", (U * S) @ Vt)
A1 = S[0] * np.outer(U[:, 0], Vt[0])
print("rang 1, erreur de Frobenius :", np.linalg.norm(A - A1).round(4), "= σ₂ =", S[1].round(4))`],
  ['k-means', `import numpy as np
rng = np.random.default_rng(2)
X = np.vstack([rng.normal(c, 0.4, size=(50, 2)) for c in ([0, 0], [3, 0], [0, 3])])
C = X[rng.choice(len(X), 3, replace=False)]
for it in range(10):
    lab = np.argmin(((X[:, None] - C[None]) ** 2).sum(-1), axis=1)   # affecter
    C = np.array([X[lab == k].mean(0) for k in range(3)])            # déplacer
    inertie = ((X - C[lab]) ** 2).sum()
    print(f"itération {it}: inertie = {inertie:.2f}")`],
  ['Une descente de gradient', `import numpy as np
f = lambda w: (1 - w[0])**2 + 5 * (w[1] - w[0]**2)**2
g = lambda w: np.array([-2 * (1 - w[0]) - 20 * w[0] * (w[1] - w[0]**2), 10 * (w[1] - w[0]**2)])
w = np.array([-1.5, 2.0])
for t in range(2001):
    w = w - 0.01 * g(w)
    if t % 400 == 0:
        print(t, w.round(4), round(f(w), 6))`],
];

/** Python and NumPy in the browser (Pyodide, CPython compiled to WebAssembly): run the workbook's kind of code without installing anything. */
export default function Python() {
  usePalette();
  const py = useRef<any>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [code, setCode] = useState(SNIPPETS[0][1]);
  const [out, setOut] = useState('');
  const [busy, setBusy] = useState(false);
  const load = async () => {
    setState('loading');
    try {
      const url = `https://cdn.jsdelivr.net/pyodide/v${VERSION}/full/`;
      const mod = await import(/* @vite-ignore */ `${url}pyodide.mjs`);
      py.current = await mod.loadPyodide({ indexURL: url });
      await py.current.loadPackage('numpy');
      setState('ready');
    } catch (e: any) { setState('error'); setOut(String(e?.message ?? e)); }
  };
  const run = async () => {
    if (!py.current) return;
    setBusy(true);
    let buf = '';
    py.current.setStdout({ batched: (s: string) => { buf += s + '\n'; } });
    py.current.setStderr({ batched: (s: string) => { buf += s + '\n'; } });
    try { await py.current.runPythonAsync(code); } catch (e: any) { buf += String(e?.message ?? e); }
    setOut(buf || '(aucune sortie)'); setBusy(false);
  };
  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.8rem' }}>
        <div className="lab-stage" style={{ minHeight: 0, background: 'var(--paper)' }}>
          <textarea value={code} onChange={(e) => setCode(e.target.value)} spellCheck={false} aria-label="Code Python"
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); }
              if (e.key === 'Tab') { e.preventDefault(); const t = e.currentTarget, s = t.selectionStart; setCode(code.slice(0, s) + '    ' + code.slice(t.selectionEnd)); setTimeout(() => (t.selectionStart = t.selectionEnd = s + 4), 0); }
            }}
            style={{ width: '100%', minHeight: '19rem', border: 0, padding: '1rem', font: '14px/1.55 ui-monospace, Menlo, Consolas, monospace', background: 'transparent', color: 'var(--ink)', resize: 'vertical', outline: 'none', tabSize: 4 }} />
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '.5rem 1rem', borderTop: '1px solid var(--rule)' }}>
            {state === 'ready' ? <Btn primary onClick={run} disabled={busy}>{busy ? 'Exécution…' : 'Exécuter'}</Btn> : <Btn primary onClick={load} disabled={state === 'loading'}>{state === 'loading' ? 'Chargement de Python…' : 'Démarrer Python (≈ 15 Mo)'}</Btn>}
            <span className="small muted">{state === 'ready' ? 'Ctrl + Entrée pour exécuter' : 'Python 3 et NumPy, dans ton navigateur'}</span>
          </div>
        </div>
        <pre className="lab-stage" style={{ minHeight: '8rem', margin: 0, padding: '1rem', background: 'var(--paper-2)', font: '13.5px/1.5 ui-monospace, Menlo, monospace', whiteSpace: 'pre-wrap', overflow: 'auto' }} aria-live="polite">{out || 'La sortie de print() s\'affiche ici.'}</pre>
      </div>
      <Controls>
        <h3>Exemples</h3>
        <div className="seg">{SNIPPETS.map(([l, c]) => <button key={l} onClick={() => setCode(c)}>{l}</button>)}</div>
        <Readout>Pyodide est CPython compilé en WebAssembly : le code s'exécute sur ta machine, sans serveur. Pour le vrai travail du cours, utilise les notebooks des dépôts dans Colab ou en local.</Readout>
        {state === 'error' && <p className="small" style={{ color: 'var(--bad)' }}>Python n'a pas pu se charger depuis le CDN jsDelivr. Vérifie ta connexion, puis réessaie.</p>}
      </Controls>
    </div>
  );
}
