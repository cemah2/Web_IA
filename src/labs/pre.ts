// Loading the precomputed results exported by scripts/precomputed.py.
import { useEffect, useState } from 'react';

export const base = () => (import.meta.env.BASE_URL.endsWith('/') ? import.meta.env.BASE_URL : import.meta.env.BASE_URL + '/');

export function usePre<T = any>(name: string): T | null {
  const [d, setD] = useState<T | null>(null);
  useEffect(() => { fetch(`${base()}wb/pre/${name}.json`).then((r) => r.json()).then(setD).catch(() => setD(null)); }, [name]);
  return d;
}

export function b64u8(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Draw a 28 × 28 grey image stored at `offset` in `bytes`, scaled to `size` pixels. Dark ink on light paper. */
export function drawDigit(ctx: CanvasRenderingContext2D, bytes: Uint8Array, offset: number, x: number, y: number, size: number, dark = false, side = 28) {
  const img = ctx.createImageData(side, side);
  for (let i = 0; i < side * side; i++) {
    const v = bytes[offset + i];
    const g = dark ? v : 255 - v;
    img.data[4 * i] = g; img.data[4 * i + 1] = g; img.data[4 * i + 2] = dark ? Math.min(255, g + 20) : g; img.data[4 * i + 3] = 255;
  }
  const tmp = document.createElement('canvas'); tmp.width = side; tmp.height = side;
  tmp.getContext('2d')!.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tmp, x, y, size, size);
}

export const TEN = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#4a3aa7', '#e87ba4', '#008300', '#e34948', '#6c7593', '#7cc7e8'];
