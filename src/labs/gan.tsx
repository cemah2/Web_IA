import { useEffect, useState } from 'react';
import { Btn, Controls, Legend, Readout, Seg, Slider, Stage, fr, useCanvas, useLoop, usePalette } from './ui';
import { Plot } from './plot';
import { usePre } from './pre';

/** GAN dynamics from chapter 27: a 1-D generator chasing a gaussian, and a 2-D ring where the generator collapses. */
export default function GAN() {
  const pal = usePalette();
  const g1 = usePre<any>('gan1d');
  const ring = usePre<any>('ring');
  const [view, setView] = useState<'1d' | 'ring'>('1d');
  const [k, setK] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [variant, setVariant] = useState<'plain' | 'mbstd'>('plain');
  const nSteps = view === '1d' ? (g1?.steps.length ?? 1) : (ring?.steps.length ?? 1);
  useEffect(() => { setK(0); setPlaying(true); }, [view, variant]);
  let acc = 0;
  useLoop(playing, (dt) => { acc += dt; if (acc > 0.5) { acc = 0; setK((x) => { if (x >= nSteps - 1) { setPlaying(false); return x; } return x + 1; }); } });
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    if (view === '1d' && g1) {
      const e = g1.edges as number[], mids = e.slice(0, -1).map((v: number, i: number) => (v + e[i + 1]) / 2);
      const ymax = Math.max(...g1.data, ...g1.fakes[k]) * 1.1;
      const pl = new Plot(ctx, W, H, pal, [e[0], e[e.length - 1]], [0, Math.max(ymax, 1.05)], [40, 14, 14, 26]);
      pl.axes({ xlabel: 'x' });
      pl.bars(mids, g1.data, e[1] - e[0], pal.blue, 0.45);
      pl.bars(mids, g1.fakes[k], e[1] - e[0], pal.orange, 0.55);
      pl.line(g1.grid, g1.d[k], pal.ink, 2.5);
      pl.hline(0.5, pal.ink3, 1, [4, 4]);
      pl.text('D(x) : « vrai » selon le discriminateur', g1.grid[4], g1.d[k][4] + 0.05, pal.ink, 'left', 'bottom', 12, true);
    } else if (view === 'ring' && ring) {
      const S = Math.min(W, H) - 60, ox = (W - S) / 2, oy = 30, R = ring.radius * 1.6;
      const X = (x: number) => ox + ((x + R) / (2 * R)) * S, Y = (y: number) => oy + S - ((y + R) / (2 * R)) * S;
      ctx.strokeStyle = pal.rule; ctx.strokeRect(ox, oy, S, S);
      ctx.fillStyle = pal.blue; ctx.globalAlpha = 0.25;
      for (const [x, y] of ring.data) { ctx.beginPath(); ctx.arc(X(x), Y(y), 2.2, 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = 0.85; ctx.fillStyle = pal.orange;
      for (const [x, y] of ring[variant][k]) { ctx.beginPath(); ctx.arc(X(x), Y(y), 2.4, 0, Math.PI * 2); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
  }, [pal, g1, ring, view, k, variant]);
  const modes = (() => {
    if (view !== 'ring' || !ring) return null;
    const pts: [number, number][] = ring[variant][k];
    const hit = new Array(ring.k).fill(0);
    for (const [x, y] of pts) { const a = Math.atan2(y, x); const m = ((Math.round((a / (2 * Math.PI)) * ring.k) % ring.k) + ring.k) % ring.k; if (Math.abs(Math.hypot(x, y) - ring.radius) < 0.3) hit[m]++; }
    return hit.filter((h) => h > pts.length * 0.02).length;
  })();
  return (
    <div className="lab-grid">
      <Stage height={500} overlay={<>{view === '1d' ? `époque ${g1?.epochs?.[k] ?? '…'}` : `pas ${ring?.steps?.[k] ?? '…'}`}</>}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Évolution d'un GAN" />
      </Stage>
      <Controls>
        <Seg label="Expérience" value={view} options={[['1d', 'Une gaussienne en 1D'], ['ring', 'Un anneau de 8 gaussiennes']]} onChange={setView} />
        {view === 'ring' && <Seg label="Discriminateur" value={variant} options={[['plain', 'simple'], ['mbstd', 'avec écart-type du mini-batch']]} onChange={setVariant} />}
        <Slider label="Instant de l'entraînement" value={k} min={0} max={Math.max(0, nSteps - 1)} step={1} onChange={(v) => { setPlaying(false); setK(Math.round(v)); }} format={(v) => `${Math.round(v) + 1} / ${nSteps}`} />
        <Btn primary onClick={() => { setK(0); setPlaying(true); }}>Rejouer l'entraînement</Btn>
        <Legend items={view === '1d' ? [[pal.blue, 'données réelles'], [pal.orange, 'échantillons du générateur'], [pal.ink, 'D(x)']] : [[pal.blue, 'données (8 modes)'], [pal.orange, 'générateur']]} />
        <Readout>
          {view === '1d' && g1 && <>cible : 𝒩({fr(g1.mu)}, {fr(g1.sigma)}²)<br />loss du discriminateur : <b>{fr(g1.loss_d[k], 3)}</b> (ln 4 ≈ 1,386 à l'équilibre)</>}
          {view === 'ring' && modes != null && <>modes couverts : <b>{modes} sur {ring.k}</b>{modes < ring.k ? ' : effondrement partiel des modes' : ''}</>}
        </Readout>
        <p className="small muted" style={{ margin: 0 }}>À l'équilibre, D(x) = 1/2 partout : le discriminateur ne sait plus distinguer. Données : les runs précalculés du chapitre 27 de workbookIA.</p>
      </Controls>
    </div>
  );
}
