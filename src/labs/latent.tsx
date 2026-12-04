import { useMemo, useState } from 'react';
import { Controls, Readout, Seg, Stage, fr, useCanvas, usePalette } from './ui';
import { b64u8, drawDigit, TEN, usePre } from './pre';

type D = { labels: number[]; ae: [number, number][]; vae: [number, number][]; ae_box: [[number, number], [number, number]]; n: number; ae_grid: string; vae_grid: string; vae_range: [number, number] };

/** The 2-D latent spaces of chapter 25: an autoencoder against a VAE, the codes of 2 000 digits and what the decoder draws. */
export default function Latent() {
  const pal = usePalette();
  const d = usePre<D>('latent');
  const [model, setModel] = useState<'ae' | 'vae'>('vae');
  const [hover, setHover] = useState<[number, number] | null>(null);
  const grids = useMemo(() => (d ? { ae: b64u8(d.ae_grid), vae: b64u8(d.vae_grid) } : null), [d]);
  const box = d ? (model === 'ae' ? d.ae_box : [[d.vae_range[0], d.vae_range[0]], [d.vae_range[1], d.vae_range[1]]]) : [[0, 0], [1, 1]];
  const codes = d ? (model === 'ae' ? d.ae : d.vae) : [];
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    if (!d || !grids) return;
    const S = Math.min(W / 2 - 30, H - 50), ox = 20, oy = 30;
    const [[x0, y0], [x1, y1]] = box;
    const X = (x: number) => ox + ((x - x0) / (x1 - x0)) * S, Y = (y: number) => oy + S - ((y - y0) / (y1 - y0)) * S;
    ctx.strokeStyle = pal.rule2; ctx.strokeRect(ox, oy, S, S);
    // the 9 × 9 decoding grid positions
    const n = d.n;
    ctx.fillStyle = pal.ink3;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const gx = x0 + ((x1 - x0) * j) / (n - 1), gy = y1 - ((y1 - y0) * i) / (n - 1); ctx.fillRect(X(gx) - 1.5, Y(gy) - 1.5, 3, 3); }
    codes.forEach(([a, b], i) => { if (a < x0 || a > x1 || b < y0 || b > y1) return; ctx.fillStyle = TEN[d.labels[i]]; ctx.globalAlpha = 0.65; ctx.beginPath(); ctx.arc(X(a), Y(b), 2.3, 0, Math.PI * 2); ctx.fill(); });
    ctx.globalAlpha = 1;
    ctx.fillStyle = pal.ink2; ctx.font = '12px "Atkinson Hyperlegible Next", sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(model === 'ae' ? 'codes de l\'autoencodeur (z₁, z₂)' : 'moyennes μ(x) du VAE, entre −3 et 3', ox, 18);
    // decoded grid
    const gx0 = W / 2 + 10, cell = Math.min((W / 2 - 30) / n, (H - 50) / n);
    const bytes = model === 'ae' ? grids.ae : grids.vae;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) drawDigit(ctx, bytes, (i * n + j) * 784, gx0 + j * cell, oy + i * cell, cell - 1, pal.dark);
    ctx.fillText('ce que dessine le décodeur en chaque point de la grille', gx0, 18);
    if (hover) {
      const [hi, hj] = hover;
      ctx.strokeStyle = pal.orange; ctx.lineWidth = 3; ctx.strokeRect(gx0 + hj * cell, oy + hi * cell, cell - 1, cell - 1);
      const gx = x0 + ((x1 - x0) * hj) / (n - 1), gy = y1 - ((y1 - y0) * hi) / (n - 1);
      ctx.beginPath(); ctx.arc(X(gx), Y(gy), 7, 0, Math.PI * 2); ctx.stroke();
    }
  }, [pal, d, grids, model, hover]);
  const onMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!d) return;
    const r = e.currentTarget.getBoundingClientRect(), W = r.width, H = r.height, n = d.n;
    const gx0 = W / 2 + 10, cell = Math.min((W / 2 - 30) / n, (H - 50) / n), S = Math.min(W / 2 - 30, H - 50);
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (x > gx0) { const j = Math.floor((x - gx0) / cell), i = Math.floor((y - 30) / cell); if (i >= 0 && j >= 0 && i < n && j < n) { setHover([i, j]); return; } }
    if (x > 20 && x < 20 + S && y > 30 && y < 30 + S) { const j = Math.round(((x - 20) / S) * (n - 1)), i = Math.round(((y - 30) / S) * (n - 1)); setHover([i, j]); return; }
    setHover(null);
  };
  const spread = useMemo(() => {
    if (!codes.length) return null;
    const m = [0, 0]; codes.forEach(([a, b]) => { m[0] += a / codes.length; m[1] += b / codes.length; });
    const s = [0, 0]; codes.forEach(([a, b]) => { s[0] += (a - m[0]) ** 2 / codes.length; s[1] += (b - m[1]) ** 2 / codes.length; });
    return { m, s: s.map(Math.sqrt) };
  }, [codes]);
  return (
    <div className="lab-grid">
      <Stage height={500} overlay={d ? undefined : 'Chargement…'} hint="Survole la grille ou le nuage">
        <canvas ref={ref} onMouseMove={onMove} onMouseLeave={() => setHover(null)} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Espace latent et images décodées" />
      </Stage>
      <Controls>
        <Seg label="Modèle" value={model} options={[['vae', 'VAE'], ['ae', 'Autoencodeur']]} onChange={setModel} />
        <div className="legend">{TEN.map((c, i) => <span key={i}><i style={{ background: c, height: 8, width: 8, borderRadius: 4 }} />{i}</span>)}</div>
        {spread && <Readout>moyenne des codes : (<b>{fr(spread.m[0])}</b> ; <b>{fr(spread.m[1])}</b>)<br />écarts-types : <b>{fr(spread.s[0])}</b> ; <b>{fr(spread.s[1])}</b><br />{model === 'vae' ? 'proche de 𝒩(0, I) : le terme KL de l\'ELBO y pousse' : 'aucune contrainte : l\'échelle et les trous sont arbitraires'}</Readout>}
        <p className="small muted" style={{ margin: 0 }}>Données : les cartes latentes précalculées du chapitre 25 de workbookIA (2 000 chiffres MNIST, encodeurs à 2 dimensions).</p>
      </Controls>
    </div>
  );
}
