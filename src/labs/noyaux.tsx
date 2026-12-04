import { useEffect, useMemo, useState } from 'react';
import { Check, Controls, Readout, Seg, Slider, Stage, fr, useCanvas, usePalette } from './ui';
import { base } from './pre';

const PRESETS: Record<string, [string, number[]]> = {
  identite: ['Identité', [0, 0, 0, 0, 1, 0, 0, 0, 0]],
  flou: ['Flou', [1, 2, 1, 2, 4, 2, 1, 2, 1].map((v) => v / 16)],
  sobelx: ['Bords verticaux (Sobel x)', [-1, 0, 1, -2, 0, 2, -1, 0, 1]],
  sobely: ['Bords horizontaux (Sobel y)', [-1, -2, -1, 0, 0, 0, 1, 2, 1]],
  laplace: ['Contours (Laplacien)', [0, 1, 0, 1, -4, 1, 0, 1, 0]],
  nettete: ['Netteté', [0, -1, 0, -1, 5, -1, 0, -1, 0]],
  relief: ['Relief', [-2, -1, 0, -1, 1, 1, 0, 1, 2]],
};

/** A 3 × 3 kernel slides over a photo: the same nine weights at every position (a convolution layer, by hand). */
export default function Noyaux() {
  const pal = usePalette();
  const [img, setImg] = useState('great_wave.jpg');
  const [k, setK] = useState<number[]>(PRESETS.sobelx[1]);
  const [preset, setPreset] = useState('sobelx');
  const [relu, setRelu] = useState(false);
  const [pool, setPool] = useState(false);
  const [stride, setStride] = useState(1);
  const [gray, setGray] = useState<{ w: number; h: number; d: Float32Array } | null>(null);
  useEffect(() => {
    const im = new Image();
    im.onload = () => {
      const S = 200, w = S, h = Math.round((S * im.height) / im.width);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d')!; ctx.drawImage(im, 0, 0, w, h);
      const px = ctx.getImageData(0, 0, w, h).data, d = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) d[i] = (0.299 * px[4 * i] + 0.587 * px[4 * i + 1] + 0.114 * px[4 * i + 2]) / 255;
      setGray({ w, h, d });
    };
    im.src = img.startsWith('blob:') ? img : `${base()}wb/ia/images/${img}`;
  }, [img]);
  const out = useMemo(() => {
    if (!gray) return null;
    const { w, h, d } = gray;
    const ow = Math.floor((w - 3) / stride) + 1, oh = Math.floor((h - 3) / stride) + 1;
    let o = new Float32Array(ow * oh);
    for (let i = 0; i < oh; i++) for (let j = 0; j < ow; j++) {
      let s = 0;
      for (let u = 0; u < 3; u++) for (let v = 0; v < 3; v++) s += k[u * 3 + v] * d[(i * stride + u) * w + j * stride + v];
      o[i * ow + j] = relu ? Math.max(0, s) : s;
    }
    let W = ow, H = oh;
    if (pool) {
      const pw = Math.floor(W / 2), ph = Math.floor(H / 2), p = new Float32Array(pw * ph);
      for (let i = 0; i < ph; i++) for (let j = 0; j < pw; j++) p[i * pw + j] = Math.max(o[2 * i * W + 2 * j], o[2 * i * W + 2 * j + 1], o[(2 * i + 1) * W + 2 * j], o[(2 * i + 1) * W + 2 * j + 1]);
      o = p; W = pw; H = ph;
    }
    return { w: W, h: H, d: o };
  }, [gray, k, relu, pool, stride]);
  const ref = useCanvas((ctx, Wc, Hc) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, Wc, Hc);
    if (!gray || !out) return;
    const half = (Wc - 30) / 2;
    const draw = (m: { w: number; h: number; d: Float32Array }, x0: number, signed: boolean) => {
      const im = ctx.createImageData(m.w, m.h);
      let mx = 1e-6; for (const v of m.d) mx = Math.max(mx, Math.abs(v));
      for (let i = 0; i < m.w * m.h; i++) {
        const v = m.d[i];
        let r, g, b;
        if (!signed) { r = g = b = v * 255; }
        else { const t = v / mx; if (t >= 0) { r = 255 - t * (255 - 235); g = 255 - t * (255 - 104); b = 255 - t * (255 - 52); } else { r = 255 + t * (255 - 42); g = 255 + t * (255 - 120); b = 255 + t * (255 - 214); } }
        im.data[4 * i] = r; im.data[4 * i + 1] = g; im.data[4 * i + 2] = b; im.data[4 * i + 3] = 255;
      }
      const tmp = document.createElement('canvas'); tmp.width = m.w; tmp.height = m.h; tmp.getContext('2d')!.putImageData(im, 0, 0);
      const sc = Math.min(half / m.w, (Hc - 40) / m.h);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tmp, x0, 30, m.w * sc, m.h * sc);
      return sc;
    };
    draw(gray, 10, false);
    const allPos = k.every((v) => v >= 0);
    draw(out, 20 + half, !(allPos || relu));
    ctx.fillStyle = pal.ink2; ctx.font = '12px "Atkinson Hyperlegible Next", sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`entrée ${gray.w} × ${gray.h} (niveaux de gris)`, 10, 18);
    ctx.fillText(`sortie ${out.w} × ${out.h}${allPos || relu ? '' : ' (orange > 0, bleu < 0)'}`, 20 + half, 18);
  }, [pal, gray, out]);
  return (
    <div className="lab-grid">
      <Stage height={440}>
        <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Image d'entrée et carte de sortie de la convolution" />
      </Stage>
      <Controls>
        <Seg label="Image" value={img} options={[['great_wave.jpg', 'La Vague'], ['starry_night.jpg', 'La Nuit étoilée'], ['composition_vii.jpg', 'Composition VII']]} onChange={setImg} />
        <label className="lab-btn" style={{ textAlign: 'center' }}>Ta propre image…<input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) setImg(URL.createObjectURL(f)); }} /></label>
        <div className="seg">{Object.entries(PRESETS).map(([key, [l, v]]) => <button key={key} aria-pressed={preset === key} onClick={() => { setPreset(key); setK(v); }}>{l}</button>)}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 4 }} aria-label="Noyau 3 × 3">
          {k.map((v, i) => <input key={i} type="number" step={0.25} value={Math.round(v * 1000) / 1000} onChange={(e) => { setPreset(''); setK((q) => q.map((x, j) => (j === i ? parseFloat(e.target.value) || 0 : x))); }} style={{ font: 'inherit', padding: '.25rem', borderRadius: 4, border: '1px solid var(--rule-2)', background: 'var(--paper)', color: 'var(--ink)', width: '100%' }} />)}
        </div>
        <Slider label="Pas (stride)" value={stride} min={1} max={4} step={1} onChange={(v) => setStride(Math.round(v))} format={(v) => String(v)} />
        <Check label="ReLU après la convolution" checked={relu} onChange={setRelu} />
        <Check label="Max-pooling 2 × 2" checked={pool} onChange={setPool} />
        <Readout>
          somme des poids : <b>{fr(k.reduce((a, b) => a + b, 0), 2)}</b> {Math.abs(k.reduce((a, b) => a + b, 0)) < 1e-9 ? '(une zone uniforme donne 0)' : ''}<br />
          taille de sortie : ⌊(n − 3)/s⌋ + 1 par côté, sans padding
        </Readout>
        <p className="small muted" style={{ margin: 0 }}>Un CNN apprend ces neuf nombres au lieu de les choisir. Images : domaine public (data/images de workbookIA).</p>
      </Controls>
    </div>
  );
}
