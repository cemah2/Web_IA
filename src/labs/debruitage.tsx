import { useMemo, useState } from 'react';
import { Btn, Check, Controls, Readout, Slider, Stage, fr, useCanvas, useLoop, usePalette } from './ui';
import { b64u8, drawDigit, usePre } from './pre';

type R = { steps: number[]; alpha_bars: number[]; xt: string; x0hat: string; final: string; shape: number[] };

/** The reverse chain of the DDPM trained in B5 on MNIST: x_t and the predicted x̂₀ for 16 samples, from noise to digit. */
export default function Debruitage() {
  const pal = usePalette();
  const d = usePre<R>('reverse');
  const [k, setK] = useState(0);
  const [showX0, setShowX0] = useState(true);
  const [playing, setPlaying] = useState(false);
  const bytes = useMemo(() => (d ? { xt: b64u8(d.xt), x0: b64u8(d.x0hat) } : null), [d]);
  const K = d ? d.shape[1] : 1;
  let acc = 0;
  useLoop(playing, (dt) => { acc += dt; if (acc > 0.45) { acc = 0; setK((x) => { if (x >= K - 1) { setPlaying(false); return x; } return x + 1; }); } });
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    if (!d || !bytes) return;
    const n = d.shape[0], cols = 8, rows = Math.ceil(n / cols);
    const panels = showX0 ? 2 : 1;
    const pw = (W - 30 * panels) / panels, cell = Math.min(pw / cols, (H - 40) / rows);
    const draw = (arr: Uint8Array, x0: number, label: string) => {
      ctx.fillStyle = pal.ink2; ctx.font = '12px "Atkinson Hyperlegible Next", sans-serif'; ctx.textAlign = 'left'; ctx.fillText(label, x0, 18);
      for (let s = 0; s < n; s++) { const off = (s * K + k) * 784; drawDigit(ctx, arr, off, x0 + (s % cols) * cell, 28 + Math.floor(s / cols) * cell, cell - 2, pal.dark); }
    };
    draw(bytes.xt, 15, `x_t, t = ${d.steps[k]}`);
    if (showX0) draw(bytes.x0, 15 + pw + 30, 'x̂₀ prédit par le réseau à cet instant');
  }, [pal, d, bytes, k, showX0]);
  return (
    <div className="lab-grid">
      <Stage height={460} overlay={d ? undefined : 'Chargement…'}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Chaîne inverse d'un DDPM sur MNIST" />
      </Stage>
      <Controls>
        <Slider label="Étape de la chaîne inverse" value={k} min={0} max={K - 1} step={1} onChange={(v) => { setPlaying(false); setK(Math.round(v)); }} format={(v) => `${Math.round(v) + 1} / ${K}`} />
        <Btn primary onClick={() => { setK(0); setPlaying(true); }}>Jouer de T à 0</Btn>
        <Check label="Montrer x̂₀ prédit" checked={showX0} onChange={setShowX0} />
        {d && <Readout>
          t = <b>{d.steps[k]}</b>, ᾱ_t = <b>{fr(d.alpha_bars[k], 4)}</b><br />
          part du signal √ᾱ_t : <b>{fr(Math.sqrt(d.alpha_bars[k]), 3)}</b>
        </Readout>}
        <p className="small muted" style={{ margin: 0 }}>Au début, x̂₀ est une moyenne floue de chiffres possibles ; il se précise à mesure que le bruit diminue. Données : la chaîne précalculée du chapitre B5 de workbookIA (U-Net entraîné sur MNIST).</p>
      </Controls>
    </div>
  );
}
