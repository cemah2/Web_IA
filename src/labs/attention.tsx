import { useMemo, useState } from 'react';
import { Check, Controls, Legend, Readout, Slider, Stage, fr, useCanvas, usePalette } from './ui';
import { Plot } from './plot';

const TOKENS = ['Le', 'chat', 'noir', 'dort', 'sur', 'le', 'tapis', 'rouge'];
// Hand-made 2-D keys and values: nouns, adjectives, verbs and function words in different directions.
const K0: [number, number][] = [[-0.6, -1], [1.6, -0.1], [0.3, 1.3], [-1.3, 0.6], [-0.8, -0.7], [-0.6, -1], [1.2, 0.7], [0.5, 1.2]];
const V0: [number, number][] = [[-1, -1.2], [1.6, 0.2], [0.2, 1.6], [-1.5, 0.8], [-1.1, -0.6], [-1, -1.2], [1.4, 0.6], [0.6, 1.4]];

/** Scaled dot-product attention: a query, the keys, softmax(q·k/√d), and the output as the weighted mean of the values. */
export default function Attention() {
  const pal = usePalette();
  const [qi, setQi] = useState(6);
  const [q, setQ] = useState<[number, number]>([1.3, 0.8]);
  const [scale, setScale] = useState(1.5);
  const [causal, setCausal] = useState(true);
  const [showAll, setShowAll] = useState(true);
  const softmax = (s: number[]) => { const m = Math.max(...s.filter(Number.isFinite)); const e = s.map((v) => (Number.isFinite(v) ? Math.exp(v - m) : 0)); const t = e.reduce((a, b) => a + b, 0); return e.map((v) => v / t); };
  const weights = (query: [number, number], i: number) => softmax(K0.map((k, j) => (causal && j > i ? -Infinity : (scale * (query[0] * k[0] + query[1] * k[1])) / Math.SQRT2)));
  const w = weights(q, qi);
  const out: [number, number] = [w.reduce((s, a, j) => s + a * V0[j][0], 0), w.reduce((s, a, j) => s + a * V0[j][1], 0)];
  const matrix = useMemo(() => TOKENS.map((_, i) => weights(i === qi ? q : K0[i], i)), [q, qi, scale, causal]);
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    const half = W * 0.52;
    const pl = new Plot(ctx, half, H, pal, [-2.2, 2.2], [-2.2, 2.2], [30, 10, 10, 22]);
    pl.axes({ grid: true });
    K0.forEach((k, j) => {
      const masked = causal && j > qi;
      ctx.globalAlpha = masked ? 0.25 : 1;
      ctx.strokeStyle = pal.blue; ctx.lineWidth = 1 + 9 * w[j]; ctx.beginPath(); ctx.moveTo(pl.X(0), pl.Y(0)); ctx.lineTo(pl.X(k[0]), pl.Y(k[1])); ctx.stroke();
      pl.dot(k[0], k[1], pal.blue, 4 + 8 * w[j]);
      pl.text(`${TOKENS[j]} ${masked ? '(masqué)' : fr(w[j] * 100, 0) + ' %'}`, k[0] + 0.1, k[1] + 0.12, pal.ink2, 'left', 'bottom', 11.5);
      ctx.globalAlpha = 1;
    });
    ctx.strokeStyle = pal.orange; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(pl.X(0), pl.Y(0)); ctx.lineTo(pl.X(q[0]), pl.Y(q[1])); ctx.stroke();
    pl.dot(q[0], q[1], pal.orange, 7, '#fff'); pl.text(`requête de « ${TOKENS[qi]} »`, q[0] + 0.1, q[1] - 0.15, pal.orange, 'left', 'top', 12, true);
    pl.dot(out[0], out[1], pal.aqua, 7, '#fff'); pl.text('sortie Σ αⱼ vⱼ', out[0] + 0.1, out[1] - 0.15, pal.aqua, 'left', 'top', 12, true);
    // attention matrix
    const n = TOKENS.length, m0 = half + 70, cs = Math.min((W - m0 - 10) / n, (H - 80) / n), y0 = 60;
    ctx.font = '11px "Atkinson Hyperlegible Next", sans-serif';
    for (let i = 0; i < n; i++) {
      if (!showAll && i !== qi) continue;
      for (let j = 0; j < n; j++) {
        const a = matrix[i][j];
        ctx.fillStyle = `rgba(235,104,52,${a})`; ctx.fillRect(m0 + j * cs, y0 + i * cs, cs - 1, cs - 1);
        ctx.strokeStyle = i === qi ? pal.ink : pal.rule; ctx.strokeRect(m0 + j * cs, y0 + i * cs, cs - 1, cs - 1);
      }
      ctx.fillStyle = i === qi ? pal.ink : pal.ink2; ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText(TOKENS[i], m0 - 6, y0 + i * cs + cs / 2);
    }
    ctx.save(); ctx.textAlign = 'left';
    for (let j = 0; j < n; j++) { ctx.save(); ctx.translate(m0 + j * cs + cs / 2, y0 - 6); ctx.rotate(-Math.PI / 3); ctx.fillStyle = pal.ink2; ctx.fillText(TOKENS[j], 0, 0); ctx.restore(); }
    ctx.restore();
    ctx.fillStyle = pal.ink2; ctx.textAlign = 'left'; ctx.fillText('matrice d\'attention (ligne = requête, colonne = clé)', m0 - 60, y0 + n * cs + 18);
  }, [pal, q, qi, scale, causal, showAll, matrix]);
  return (
    <div className="lab-grid">
      <Stage height={500} hint="Clique dans le plan pour orienter la requête">
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block', cursor: 'crosshair' }} aria-label="Requête, clés et matrice d'attention"
          onClick={(e) => { const rc = e.currentTarget.getBoundingClientRect(); const half = rc.width * 0.52; const x = e.clientX - rc.left, y = e.clientY - rc.top; if (x > half) return; setQ([-2.2 + ((x - 30) / (half - 40)) * 4.4, 2.2 - ((y - 10) / (rc.height - 32)) * 4.4]); }} />
      </Stage>
      <Controls>
        <div className="ctl"><span className="lbl">Token qui pose la requête</span><div className="seg">{TOKENS.map((t, i) => <button key={i} aria-pressed={qi === i} onClick={() => setQi(i)}>{t}</button>)}</div></div>
        <Slider label="Requête q, 1re coordonnée" value={q[0]} min={-2.2} max={2.2} step={0.05} onChange={(v) => setQ([v, q[1]])} />
        <Slider label="Requête q, 2e coordonnée" value={q[1]} min={-2.2} max={2.2} step={0.05} onChange={(v) => setQ([q[0], v])} />
        <Slider label="Netteté (échelle des scores)" value={scale} min={0.1} max={6} onChange={setScale} />
        <Check label="Masque causal (pas de regard vers le futur)" checked={causal} onChange={setCausal} />
        <Check label="Afficher toute la matrice" checked={showAll} onChange={setShowAll} />
        <Legend items={[[pal.orange, 'requête q'], [pal.blue, 'clés kⱼ (épaisseur = poids)'], [pal.aqua, 'sortie']]} />
        <Readout>
          αⱼ = softmax(q · kⱼ / √d)<br />
          poids le plus fort : <b>{TOKENS[w.indexOf(Math.max(...w))]}</b> ({fr(Math.max(...w) * 100, 1)} %)<br />
          entropie des poids : <b>{fr(-w.reduce((s, a) => s + (a > 0 ? a * Math.log2(a) : 0), 0), 2)} bits</b>
        </Readout>
        <p className="small muted" style={{ margin: 0 }}>Ici d = 2 et les vecteurs sont posés à la main. Dans un Transformer, q = x W<sub>Q</sub>, k = x W<sub>K</sub> et v = x W<sub>V</sub> sont appris.</p>
      </Controls>
    </div>
  );
}
