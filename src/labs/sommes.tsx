import { useMemo, useState } from 'react';
import { Btn, Controls, Legend, Readout, Seg, Slider, Stage, fr, rng, useCanvas, usePalette } from './ui';
import { Plot } from './plot';

const canvasStyle = { width: '100%', height: '100%', display: 'block' } as const;

function Gauss() {
  const pal = usePalette();
  const [n, setN] = useState(8);
  const [kind, setKind] = useState<'k' | 'odd'>('k');
  const [copy, setCopy] = useState(true);
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const cols = kind === 'k' ? n : n, rows = kind === 'k' ? n + 1 : n;
    const s = Math.min((W - 60) / cols, (H - 70) / rows);
    const x0 = (W - s * cols) / 2, y0 = H - 40;
    ctx.font = '12px "Atkinson Hyperlegible Next", system-ui, sans-serif';
    const sq = (i: number, j: number, col: string, alpha: number) => {
      ctx.fillStyle = col; ctx.globalAlpha = alpha; ctx.fillRect(x0 + i * s + 1, y0 - (j + 1) * s + 1, s - 2, s - 2); ctx.globalAlpha = 1;
    };
    if (kind === 'k') {
      for (let k = 1; k <= n; k++) {
        for (let j = 0; j < k; j++) sq(k - 1, j, pal.blue, 0.85);
        if (copy) for (let j = k; j < n + 1; j++) sq(k - 1, j, pal.orange, 0.55);
        ctx.fillStyle = pal.ink2; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        if (s > 14) ctx.fillText(String(k), x0 + (k - 0.5) * s, y0 + 6);
      }
    } else {
      // n² as nested L-shapes: the k-th gnomon has 2k − 1 squares
      const pal2 = [pal.blue, pal.aqua, pal.orange, pal.violet, pal.magenta, pal.yellow];
      for (let k = 1; k <= n; k++) {
        const col = pal2[(k - 1) % pal2.length];
        for (let i = 0; i < k; i++) sq(i, k - 1, col, 0.8);
        for (let j = 0; j < k - 1; j++) sq(k - 1, j, col, 0.8);
      }
    }
  }, [pal, n, kind, copy]);
  const sum = kind === 'k' ? (n * (n + 1)) / 2 : n * n;
  return (
    <div className="lab-grid">
      <Stage height={440}><canvas ref={ref} style={canvasStyle} aria-label="Une somme dessinée avec des carrés" /></Stage>
      <Controls>
        <Seg value={kind} onChange={setKind} options={[['k', 'Σ k (Gauss)'], ['odd', 'Σ (2k − 1)']]} />
        <Slider label="n" value={n} min={1} max={30} step={1} onChange={(v) => setN(Math.round(v))} format={(v) => String(v)} />
        {kind === 'k' && <Btn onClick={() => setCopy((c) => !c)}>{copy ? 'Retirer la copie retournée' : 'Ajouter la copie retournée'}</Btn>}
        <Readout>
          {kind === 'k' ? <>1 + 2 + … + {n} = Σ<sub>k=1</sub><sup>{n}</sup> k = <b>{sum}</b><br />
            {copy ? `Avec sa copie retournée, l'escalier remplit un rectangle ${n} × ${n + 1} : la somme vaut la moitié, ${n} × ${n + 1} / 2.` : 'Ajoute la copie retournée : que forment les deux escaliers ?'}</> : <>1 + 3 + 5 + … + {2 * n - 1} = Σ<sub>k=1</sub><sup>{n}</sup> (2k − 1) = <b>{sum}</b> = {n}²<br />Chaque équerre ajoute 2k − 1 carrés et agrandit le carré d'un rang.</>}
        </Readout>
      </Controls>
    </div>
  );
}

function Geometric() {
  const pal = usePalette();
  const [q, setQ] = useState(0.5);
  const [n, setN] = useState(12);
  const terms = Array.from({ length: n }, (_, k) => q ** k);
  const partial = terms.reduce<number[]>((acc, t) => [...acc, (acc[acc.length - 1] ?? 0) + t], []);
  const lim = Math.abs(q) < 1 ? 1 / (1 - q) : NaN;
  const ref = useCanvas((ctx, W, H) => {
    const top = Math.min(40, Math.max(2.2, ...partial.map(Math.abs)) * 1.12);
    const bot = Math.min(0, ...partial, ...terms) * 1.12 - 0.1;
    const pl = new Plot(ctx, W, H, pal, [-0.6, n - 0.4], [Math.max(-40, bot), top], [44, 12, 14, 30]);
    pl.clear(); pl.axes({ xlabel: 'nombre de termes − 1', ylabel: 'valeur' });
    pl.hline(0, pal.ink3, 1);
    pl.bars(terms.map((_, k) => k), terms, 0.6, pal.aqua, 0.55);
    pl.line(partial.map((_, k) => k), partial, pal.blue, 2.5);
    partial.forEach((v, k) => pl.dot(k, v, pal.blue, 4));
    if (Number.isFinite(lim)) { pl.hline(lim, pal.orange, 2, [6, 4]); pl.text(`1 / (1 − q) = ${fr(lim, 3)}`, n - 0.5, lim, pal.orange, 'right', 'bottom', 12, true); }
  }, [pal, q, n]);
  const Sn = partial[n - 1];
  return (
    <div className="lab-grid">
      <Stage height={440}><canvas ref={ref} style={canvasStyle} aria-label="Termes et sommes partielles d'une suite géométrique" /></Stage>
      <Controls>
        <Slider label="raison q" value={q} min={-1.2} max={1.2} step={0.01} onChange={setQ} />
        <Slider label="nombre de termes n" value={n} min={1} max={40} step={1} onChange={(v) => setN(Math.round(v))} format={(v) => String(v)} />
        <Legend items={[[pal.aqua, 'termes qᵏ'], [pal.blue, 'sommes partielles Sₙ'], [pal.orange, 'limite', 'dash']]} />
        <Readout>
          S<sub>{n}</sub> = 1 + q + … + q<sup>{n - 1}</sup> = <b>{fr(Sn, 4)}</b><br />
          {Math.abs(q - 1) > 1e-9 ? <>formule : (1 − q<sup>{n}</sup>) / (1 − q) = {fr((1 - q ** n) / (1 - q), 4)}<br /></> : <>q = 1 : n fois le premier terme, {n}<br /></>}
          {Math.abs(q) < 1 ? `|q| < 1 : la somme infinie vaut ${fr(lim, 4)}.` : q <= -1 ? 'q ≤ −1 : les sommes oscillent sans se poser.' : 'q ≥ 1 : la somme grandit sans limite.'}
        </Readout>
      </Controls>
    </div>
  );
}

function Products() {
  const pal = usePalette();
  const [seed, setSeed] = useState(3);
  const [n, setN] = useState(4);
  const { a, b } = useMemo(() => {
    const r = rng(seed * 13 + n);
    const g = () => Math.round(r.u() * 6) - 1;
    return { a: Array.from({ length: n }, g), b: Array.from({ length: n }, g) };
  }, [seed, n]);
  const sa = a.reduce((s, v) => s + v, 0), sb = b.reduce((s, v) => s + v, 0);
  const dot = a.reduce((s, v, i) => s + v * b[i], 0);
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const c = Math.min((W - 120) / (n + 1), (H - 60) / (n + 1));
    const x0 = (W - c * (n + 1)) / 2 + c, y0 = 30 + c;
    ctx.font = `${Math.min(16, c * 0.38)}px "Atkinson Hyperlegible Next", system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const mx = Math.max(1, ...a.flatMap((x) => b.map((y) => Math.abs(x * y))));
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = pal.blue; ctx.fillText(`a${i + 1} = ${a[i]}`, x0 - c * 0.55, y0 + (i + 0.5) * c);
      ctx.fillStyle = pal.orange; ctx.fillText(`b${i + 1} = ${b[i]}`, x0 + (i + 0.5) * c, y0 - c * 0.45);
      for (let j = 0; j < n; j++) {
        const v = a[i] * b[j];
        ctx.fillStyle = v >= 0 ? pal.aqua : pal.magenta; ctx.globalAlpha = 0.12 + 0.55 * (Math.abs(v) / mx);
        ctx.fillRect(x0 + j * c + 1, y0 + i * c + 1, c - 2, c - 2); ctx.globalAlpha = 1;
        if (i === j) { ctx.strokeStyle = pal.ink; ctx.lineWidth = 2.5; ctx.strokeRect(x0 + j * c + 2, y0 + i * c + 2, c - 4, c - 4); }
        ctx.fillStyle = pal.ink; ctx.fillText(String(v), x0 + (j + 0.5) * c, y0 + (i + 0.5) * c);
      }
    }
  }, [pal, a, b, n]);
  return (
    <div className="lab-grid">
      <Stage height={440}><canvas ref={ref} style={canvasStyle} aria-label="Tableau des produits aᵢ bⱼ" /></Stage>
      <Controls>
        <Slider label="nombre de termes" value={n} min={2} max={7} step={1} onChange={(v) => setN(Math.round(v))} format={(v) => String(v)} />
        <Btn onClick={() => setSeed((s) => s + 1)}>Autres nombres</Btn>
        <Readout>
          (Σ aₖ)(Σ bₖ) = {sa} × {sb} = <b>{sa * sb}</b> : la somme de <b>tout</b> le tableau.<br />
          Σ aₖ bₖ = <b>{dot}</b> : la somme de la <b>diagonale</b> seulement (encadrée).<br />
          Σ aₖ bₖ est le produit scalaire de a et b : le calcul d'un neurone.
        </Readout>
      </Controls>
    </div>
  );
}

type Expr = { label: string; f: (a: boolean, b: boolean, c: boolean) => boolean };
const PAIRS: { title: string; l: Expr; r: Expr; three?: boolean }[] = [
  { title: 'De Morgan (et)', l: { label: 'non (A et B)', f: (a, b) => !(a && b) }, r: { label: '(non A) ou (non B)', f: (a, b) => !a || !b } },
  { title: 'De Morgan (ou)', l: { label: 'non (A ou B)', f: (a, b) => !(a || b) }, r: { label: '(non A) et (non B)', f: (a, b) => !a && !b } },
  { title: 'Distributivité', three: true, l: { label: 'A et (B ou C)', f: (a, b, c) => a && (b || c) }, r: { label: '(A et B) ou (A et C)', f: (a, b, c) => (a && b) || (a && c) } },
  { title: 'Implication', l: { label: 'A ⇒ B', f: (a, b) => !a || b }, r: { label: 'non B ⇒ non A (contraposée)', f: (a, b) => b || !a } },
  { title: 'Réciproque ?', l: { label: 'A ⇒ B', f: (a, b) => !a || b }, r: { label: 'B ⇒ A (réciproque)', f: (a, b) => !b || a } },
  { title: 'Piège', l: { label: 'non (A et B)', f: (a, b) => !(a && b) }, r: { label: '(non A) et (non B)', f: (a, b) => !a && !b } },
];

function Sets() {
  const pal = usePalette();
  const [k, setK] = useState(0);
  const P = PAIRS[k];
  const pts = useMemo(() => { const r = rng(9); return Array.from({ length: 160 }, () => [r.u(), r.u()] as [number, number]); }, []);
  const circles = P.three ? [[0.38, 0.42, 0.24], [0.62, 0.42, 0.24], [0.5, 0.64, 0.24]] : [[0.4, 0.5, 0.27], [0.6, 0.5, 0.27]];
  const inside = (x: number, y: number) => circles.map(([cx, cy, r]) => (x - cx) ** 2 + (y - cy) ** 2 < r * r);
  const mem = pts.map(([x, y]) => inside(x, y));
  const nA = mem.filter((m) => m[0]).length, nB = mem.filter((m) => m[1]).length, nAB = mem.filter((m) => m[0] && m[1]).length, nAuB = mem.filter((m) => m[0] || m[1]).length;
  const same = [0, 1].every((a) => [0, 1].every((b) => [0, 1].every((c) => P.l.f(!!a, !!b, !!c) === P.r.f(!!a, !!b, !!c))));
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const wide = W > 560;
    const side = wide ? Math.min((W - 60) / 2, H - 70) : Math.min(W - 40, (H - 90) / 2);
    const boxes = wide ? [[20, 40], [40 + side, 40]] : [[(W - side) / 2, 30], [(W - side) / 2, 60 + side]];
    [P.l, P.r].forEach((e, idx) => {
      const [bx, by] = boxes[idx];
      const res = 90, img = ctx.createImageData(res, res);
      const col = parseInt((idx === 0 ? pal.blue : pal.orange).slice(1), 16);
      for (let j = 0; j < res; j++) for (let i = 0; i < res; i++) {
        const m = inside((i + 0.5) / res, (j + 0.5) / res);
        const on = e.f(m[0], m[1], m[2] ?? false);
        const q = (j * res + i) * 4;
        img.data[q] = (col >> 16) & 255; img.data[q + 1] = (col >> 8) & 255; img.data[q + 2] = col & 255; img.data[q + 3] = on ? 120 : 0;
      }
      const tmp = document.createElement('canvas'); tmp.width = res; tmp.height = res; tmp.getContext('2d')!.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true; ctx.drawImage(tmp, bx, by, side, side);
      ctx.strokeStyle = pal.ink3; ctx.lineWidth = 1; ctx.strokeRect(bx, by, side, side);
      circles.forEach(([cx, cy, r], ci) => {
        ctx.strokeStyle = pal.ink; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(bx + cx * side, by + cy * side, r * side, 0, 2 * Math.PI); ctx.stroke();
        ctx.fillStyle = pal.ink; ctx.font = '700 14px "Atkinson Hyperlegible Next", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const lx = cx + (cx < 0.5 ? -1 : cx > 0.5 ? 1 : 0) * r * 0.75, ly = cy + (ci === 2 ? r * 0.75 : -r * 0.78);
        ctx.fillText('ABC'[ci], bx + lx * side, by + ly * side);
      });
      ctx.fillStyle = pal.ink2; ctx.font = '13px "Atkinson Hyperlegible Next", system-ui, sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom';
      ctx.fillText(e.label, bx, by - 6);
      if (!P.three && idx === 0) pts.forEach(([x, y]) => { ctx.fillStyle = pal.ink3; ctx.globalAlpha = 0.6; ctx.fillRect(bx + x * side - 1.5, by + y * side - 1.5, 3, 3); ctx.globalAlpha = 1; });
    });
  }, [pal, k]);
  const vars = P.three ? ['A', 'B', 'C'] : ['A', 'B'];
  const rows = P.three ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 1, 2, 3];
  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.8rem' }}>
        <Stage height={420}><canvas ref={ref} style={canvasStyle} aria-label="Deux expressions logiques dessinées en diagrammes de Venn" /></Stage>
        <div className="table-wrap"><table className="small"><thead><tr>{vars.map((v) => <th key={v}>{v}</th>)}<th style={{ color: pal.blue }}>{P.l.label}</th><th style={{ color: pal.orange }}>{P.r.label}</th></tr></thead>
          <tbody>{rows.map((r) => { const bits = vars.map((_, i) => !!((r >> (vars.length - 1 - i)) & 1)); const L = P.l.f(bits[0], bits[1], bits[2] ?? false), R = P.r.f(bits[0], bits[1], bits[2] ?? false); return (
            <tr key={r}>{bits.map((b, i) => <td key={i}>{b ? 'V' : 'F'}</td>)}<td><b>{L ? 'V' : 'F'}</b></td><td style={{ color: L !== R ? 'var(--bad)' : undefined }}><b>{R ? 'V' : 'F'}</b></td></tr>
          ); })}</tbody></table></div>
      </div>
      <Controls>
        <div className="seg">{PAIRS.map((p, i) => <button key={p.title} aria-pressed={i === k} onClick={() => setK(i)}>{p.title}</button>)}</div>
        <Readout>
          {same ? <><b>Mêmes régions, même table :</b> les deux expressions sont équivalentes.</> : <><b>Les régions diffèrent</b> : les deux expressions ne sont pas équivalentes (lignes en rouge dans la table).</>}
        </Readout>
        {!P.three && <Readout>
          Avec les {pts.length} points : |A| = {nA}, |B| = {nB}, |A ∩ B| = {nAB}<br />
          |A ∪ B| = {nAuB} = {nA} + {nB} − {nAB} : on retire l'intersection, comptée deux fois.
        </Readout>}
      </Controls>
    </div>
  );
}

/** Logic, sets, Σ and Π: sums seen as pictures, products of sums, Venn diagrams and De Morgan. */
export default function Sommes() {
  const [tab, setTab] = useState<'g' | 'q' | 'p' | 's'>('g');
  return (
    <div style={{ display: 'grid', gap: '.8rem' }}>
      <Seg value={tab} onChange={setTab} options={[['g', 'Sommes en carrés'], ['q', 'Somme géométrique'], ['p', 'Σ aₖbₖ ou (Σ aₖ)(Σ bₖ) ?'], ['s', 'Ensembles et logique']]} />
      {tab === 'g' ? <Gauss /> : tab === 'q' ? <Geometric /> : tab === 'p' ? <Products /> : <Sets />}
    </div>
  );
}
