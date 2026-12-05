import { useMemo, useState } from 'react';
import { Btn, Controls, Legend, Readout, Seg, Slider, Stage, fr, rng, useCanvas, usePalette } from './ui';
import { useChallenge } from './challenge';
import { Plot } from './plot';
import { usePre } from './pre';

type Book = { key: string; lang: string; title: string; train: string; test: string };
const MAXN = 7;
const TRAIN = 160_000;

type Model = { grams: Map<string, number>; ctx: Map<string, number>; V: string[] };
function build(text: string, V: string[]): Model {
  const grams = new Map<string, number>(), ctx = new Map<string, number>();
  for (let i = 0; i < text.length; i++) {
    for (let o = 1; o <= MAXN && o <= i + 1; o++) {
      const g = text.slice(i - o + 1, i + 1);
      grams.set(g, (grams.get(g) ?? 0) + 1);
      const c = g.slice(0, -1);
      ctx.set(c, (ctx.get(c) ?? 0) + 1);
    }
  }
  return { grams, ctx, V };
}
type Smooth = { kind: 'add' | 'interp'; a: number };
/**
 * P(c | the last n − 1 characters).
 * Additive smoothing: (N(ctx, c) + α) / (N(ctx) + αV), which gives every unseen character the same small share.
 * Smoothing by the lower order: (N(ctx, c) + β P_{n−1}(c | shorter ctx)) / (N(ctx) + β), the prior is the model of
 * order n − 1; a context never seen falls back to it entirely.
 */
function dist(m: Model, context: string, n: number, sm: Smooth): number[] {
  const V = m.V.length;
  if (sm.kind === 'add') {
    const c = n === 1 ? '' : context.slice(Math.max(0, context.length - (n - 1)));
    const tot = m.ctx.get(c) ?? 0;
    return m.V.map((ch) => ((m.grams.get(c + ch) ?? 0) + sm.a) / (tot + sm.a * V));
  }
  let p = m.V.map(() => 1 / V);
  for (let o = 1; o <= n; o++) {
    const c = o === 1 ? '' : context.slice(Math.max(0, context.length - (o - 1)));
    if (c.length < o - 1) break;
    const tot = m.ctx.get(c) ?? 0;
    if (!tot) break;
    p = m.V.map((ch, j) => ((m.grams.get(c + ch) ?? 0) + sm.a * p[j]) / (tot + sm.a));
  }
  return p;
}
function prob(m: Model, context: string, ch: string, n: number, sm: Smooth): number {
  const V = m.V.length;
  if (sm.kind === 'add') {
    const c = n === 1 ? '' : context.slice(Math.max(0, context.length - (n - 1)));
    return ((m.grams.get(c + ch) ?? 0) + sm.a) / ((m.ctx.get(c) ?? 0) + sm.a * V);
  }
  let p = 1 / V;
  for (let o = 1; o <= n; o++) {
    const c = o === 1 ? '' : context.slice(Math.max(0, context.length - (o - 1)));
    const tot = m.ctx.get(c) ?? 0;
    if (!tot) break;
    p = ((m.grams.get(c + ch) ?? 0) + sm.a * p) / (tot + sm.a);
  }
  return p;
}
function bitsPerChar(m: Model, text: string, n: number, sm: Smooth, limit = 12_000): number {
  const ok = new Set(m.V);
  let s = 0, k = 0;
  for (let i = n; i < Math.min(text.length, limit + n); i++) {
    if (!ok.has(text[i])) continue;
    s -= Math.log2(prob(m, text.slice(i - n + 1, i), text[i], n, sm)); k++;
  }
  return s / Math.max(1, k);
}

/** A character n-gram language model trained in the browser on a novel: generation with a temperature, and perplexity. */
export default function Langue() {
  const pal = usePalette();
  const data = usePre<{ books: Book[] }>('lm_texts');
  const [bk, setBk] = useState('holmes');
  const [n, setN] = useState(4);
  const [kind, setKind] = useState<'add' | 'interp'>('interp');
  const [lgA, setLgA] = useState(-2);
  const [lgB, setLgB] = useState(0.5);
  const [temp, setTemp] = useState(0.8);
  const [prompt, setPrompt] = useState('');
  const [seed, setSeed] = useState(1);
  const alpha = 10 ** lgA, beta = 10 ** lgB;
  const sm: Smooth = kind === 'add' ? { kind, a: alpha } : { kind, a: beta };
  const book = data?.books.find((b) => b.key === bk);
  const other = data?.books.find((b) => b.key !== bk);
  const V = useMemo(() => (data ? Array.from(new Set(data.books.flatMap((b) => [...b.train, ...b.test]))).sort() : []), [data]);
  const model = useMemo(() => (book ? build(book.train.slice(0, TRAIN), V) : null), [book, V]);
  const curves = useMemo(() => {
    if (!model || !book || !other) return null;
    const orders = Array.from({ length: MAXN }, (_, i) => i + 1);
    return {
      train: orders.map((o) => bitsPerChar(model, book.train.slice(0, 15_000), o, sm)),
      test: orders.map((o) => bitsPerChar(model, book.test, o, sm)),
      other: orders.map((o) => bitsPerChar(model, other.test, o, sm, 6000)),
    };
  }, [model, kind, alpha, beta]);
  const start = prompt || (book?.lang === 'fr' ? 'phileas fogg ' : 'sherlock holmes ');
  const sample = useMemo(() => {
    if (!model) return '';
    const r = rng(seed * 101 + n);
    let out = start.toLowerCase();
    for (let i = 0; i < 360; i++) {
      const p = dist(model, out, n, sm).map((v) => Math.pow(v, 1 / temp));
      const s = p.reduce((a, b) => a + b, 0);
      let u = r.u() * s, j = 0;
      while (j < p.length - 1 && u > p[j]) { u -= p[j]; j++; }
      out += model.V[j];
    }
    return out;
  }, [model, n, kind, alpha, beta, temp, seed, start]);
  const next = useMemo(() => {
    if (!model) return [];
    const p = dist(model, start.toLowerCase(), n, sm);
    return model.V.map((c, i) => [c, p[i]] as [string, number]).sort((a, b) => b[1] - a[1]).slice(0, 14);
  }, [model, start, n, kind, alpha, beta]);
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    if (!curves) return;
    const wide = W > 640, w1 = wide ? W * 0.55 : W, h1 = wide ? H : H * 0.55;
    const top = Math.min(7, Math.max(...curves.other, ...curves.test) * 1.08);
    const pl = new Plot(ctx, w1, h1, pal, [0.6, MAXN + 0.4], [0, top], [44, 12, 14, 30]);
    pl.axes({ xt: [1, 2, 3, 4, 5, 6, 7], xlabel: 'ordre n (contexte de n − 1 caractères)', ylabel: 'bits par caractère' });
    const xs = curves.train.map((_, i) => i + 1);
    pl.line(xs, curves.train, pal.blue, 2.5);
    pl.line(xs, curves.test, pal.orange, 2.5);
    pl.line(xs, curves.other, pal.violet, 2, [6, 4]);
    for (const [c, k] of [[pal.blue, 'train'], [pal.orange, 'test'], [pal.violet, 'other']] as const) pl.dot(n, (curves as any)[k][n - 1], c, 6, '#fff');
    pl.hline(Math.log2(V.length), pal.ink3, 1, [2, 3]);
    pl.text(`au hasard : log₂ ${V.length} = ${fr(Math.log2(V.length), 2)}`, MAXN + 0.35, Math.log2(V.length), pal.ink3, 'right', 'bottom', 11);
    ctx.save(); if (wide) ctx.translate(w1, 0); else ctx.translate(0, h1);
    const W2 = wide ? W - w1 : W, H2 = wide ? H : H - h1;
    const p2 = new Plot(ctx, W2, H2, pal, [-0.6, next.length - 0.4], [0, Math.max(0.2, (next[0]?.[1] ?? 0) * 1.15)], [40, 10, 26, 26]);
    p2.axes({ xt: [], ylabel: 'P(caractère suivant)' });
    next.forEach(([c, p], i) => { p2.bars([i], [p], 0.75, pal.aqua, 0.85); p2.text(c === ' ' ? '␣' : c, i, -0.0, pal.ink, 'center', 'top', 13, true); });
    const ctxShown = start.slice(Math.max(0, start.length - (n - 1)));
    p2.ctx.fillStyle = pal.ink2; p2.ctx.font = '12px "Atkinson Hyperlegible Next", system-ui, sans-serif'; p2.ctx.textAlign = 'left'; p2.ctx.textBaseline = 'top';
    p2.ctx.fillText(n === 1 ? 'sans contexte (n = 1)' : `après « ${ctxShown.replace(/ /g, '␣')} »`, 8, 6);
    ctx.restore();
  }, [pal, curves, n, next, V.length]);
  const ppl = (b: number) => fr(2 ** b, 1);
  useChallenge('ppl5', !!curves && 2 ** curves.test[n - 1] < 5);
  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.8rem' }}>
        <Stage height={380} overlay={!data ? 'Chargement des deux romans…' : undefined}>
          <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Bits par caractère selon l'ordre du modèle, et probabilités du caractère suivant" />
        </Stage>
        <div className="readout" style={{ font: '14px/1.6 ui-monospace, Menlo, Consolas, monospace', whiteSpace: 'pre-wrap', minHeight: '9rem' }} aria-live="polite">
          <span style={{ color: 'var(--ink-3)' }}>{start}</span>{sample.slice(start.length)}
        </div>
      </div>
      <Controls>
        <Seg label="Roman d'entraînement" value={bk} onChange={(v) => { setBk(v); setPrompt(''); }} options={[['holmes', 'Holmes (anglais)'], ['verne', 'Verne (français)']]} />
        <Slider label="Ordre n" value={n} min={1} max={MAXN} step={1} onChange={(v) => setN(Math.round(v))} format={(v) => String(v)} />
        <Seg label="Lissage" value={kind} onChange={setKind} options={[['interp', 'par l\'ordre inférieur'], ['add', 'additif']]} />
        {kind === 'add'
          ? <Slider label="α ajouté à chaque compte" value={lgA} min={-4} max={0} step={0.1} onChange={setLgA} format={() => fr(alpha, alpha < 0.01 ? 4 : 2)} />
          : <Slider label="β, le poids de l'ordre inférieur" value={lgB} min={-1} max={2} step={0.05} onChange={setLgB} format={() => fr(beta, beta < 1 ? 2 : 1)} />}
        <Slider label="Température" value={temp} min={0.1} max={2} step={0.05} onChange={setTemp} />
        <div className="ctl">
          <label htmlFor="lm-prompt"><span>Début du texte</span></label>
          <input id="lm-prompt" className="lab-input" value={prompt} placeholder={start} onChange={(e) => setPrompt(e.target.value.toLowerCase())} />
        </div>
        <Btn primary onClick={() => setSeed((s) => s + 1)}>Générer un autre texte</Btn>
        <Legend items={[[pal.blue, 'texte d\'entraînement'], [pal.orange, 'fin du roman, jamais vue'], [pal.violet, 'l\'autre roman (autre langue)', 'dash']]} />
        {curves && <Readout>
          ordre {n} : <b>{fr(curves.test[n - 1], 2)} bits</b> par caractère sur la fin du roman, perplexité <b>{ppl(curves.test[n - 1])}</b><br />
          sur l'entraînement : {fr(curves.train[n - 1], 2)} bits (perplexité {ppl(curves.train[n - 1])})<br />
          sur l'autre roman : {fr(curves.other[n - 1], 2)} bits (perplexité {ppl(curves.other[n - 1])})<br />
          {model && <>{model.grams.size.toLocaleString('fr-FR')} n-grammes comptés sur {TRAIN.toLocaleString('fr-FR')} caractères.</>}
        </Readout>}
      </Controls>
    </div>
  );
}
