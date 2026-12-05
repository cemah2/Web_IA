import { useMemo, useState } from 'react';
import { Controls, Legend, Readout, Seg, Stage, fr, useCanvas, usePalette } from './ui';
import { useChallenge } from './challenge';
import { Plot } from './plot';

type Fmt = { key: string; name: string; E: number; M: number; bias: number; ieee: boolean; use: string };
const FMTS: Fmt[] = [
  { key: 'f32', name: 'float32', E: 8, M: 23, bias: 127, ieee: true, use: 'le format par défaut de NumPy (float64 mis à part) et de PyTorch' },
  { key: 'f16', name: 'float16', E: 5, M: 10, bias: 15, ieee: true, use: 'la précision mixte sur GPU' },
  { key: 'bf16', name: 'bfloat16', E: 8, M: 7, bias: 127, ieee: true, use: 'l\'entraînement des grands modèles : la plage du float32, moins de chiffres' },
  { key: 'e4m3', name: 'FP8 E4M3', E: 4, M: 3, bias: 7, ieee: false, use: 'l\'inférence et certains entraînements récents' },
  { key: 'e5m2', name: 'FP8 E5M2', E: 5, M: 2, bias: 15, ieee: true, use: 'les gradients en FP8' },
];

const pow2 = (k: number) => Math.pow(2, k);
const maxFinite = (f: Fmt) => (f.ieee ? (2 - pow2(-f.M)) * pow2(2 ** f.E - 2 - f.bias) : (2 - 2 * pow2(-f.M)) * pow2(2 ** f.E - 1 - f.bias));
const minNormal = (f: Fmt) => pow2(1 - f.bias);
const minSub = (f: Fmt) => pow2(1 - f.bias - f.M);

function roundHalfEven(n: number) {
  const r = Math.round(n);
  return Math.abs(n % 1) === 0.5 && r % 2 !== 0 ? r - 1 : r;
}
/** Nearest value of the format (round half to even), with ±Infinity or NaN on overflow. */
function roundTo(x: number, f: Fmt): number {
  if (Number.isNaN(x)) return NaN;
  if (!Number.isFinite(x)) return f.ieee ? x : NaN;
  if (f.key === 'f32') return Math.fround(x);
  if (x === 0) return x;
  const a = Math.abs(x), s = Math.sign(x);
  let e = Math.floor(Math.log2(a));
  if (pow2(e) > a) e--; if (pow2(e + 1) <= a) e++;
  const q = pow2(Math.max(e, 1 - f.bias) - f.M);
  const v = roundHalfEven(a / q) * q;
  const mx = maxFinite(f);
  if (v > mx) return f.ieee ? s * Infinity : NaN;
  return s * v;
}
type Bits = { s: number; e: number; m: number };
function encode(v: number, f: Fmt): Bits {
  const ones = 2 ** f.E - 1;
  if (Number.isNaN(v)) return { s: 0, e: ones, m: 2 ** f.M - 1 };
  const s = v < 0 || Object.is(v, -0) ? 1 : 0;
  const a = Math.abs(v);
  if (!Number.isFinite(a)) return { s, e: ones, m: 0 };
  if (a === 0) return { s, e: 0, m: 0 };
  if (a < minNormal(f)) return { s, e: 0, m: Math.round(a / minSub(f)) };
  let e = Math.floor(Math.log2(a));
  if (pow2(e) > a) e--; if (pow2(e + 1) <= a) e++;
  return { s, e: e + f.bias, m: Math.round((a / pow2(e) - 1) * 2 ** f.M) };
}
function decode(b: Bits, f: Fmt): number {
  const ones = 2 ** f.E - 1, sg = b.s ? -1 : 1;
  if (f.ieee && b.e === ones) return b.m === 0 ? sg * Infinity : NaN;
  if (!f.ieee && b.e === ones && b.m === 2 ** f.M - 1) return NaN;
  if (b.e === 0) return sg * b.m * minSub(f);
  return sg * (1 + b.m / 2 ** f.M) * pow2(b.e - f.bias);
}
/** Exact decimal expansion of a finite double that is a dyadic rational (every value of these formats is). */
function exactDecimal(v: number): string {
  if (!Number.isFinite(v)) return Number.isNaN(v) ? 'NaN' : v > 0 ? '+∞' : '−∞';
  if (v === 0) return Object.is(v, -0) ? '−0' : '0';
  const neg = v < 0; let a = Math.abs(v);
  let k = 0;
  while (a % 1 !== 0) { a *= 2; k--; }
  let int = BigInt(a);
  let out: string;
  if (k === 0) out = int.toString();
  else {
    int *= 5n ** BigInt(-k);
    let d = int.toString().padStart(-k + 1, '0');
    out = d.slice(0, d.length + k) + ',' + d.slice(d.length + k);
  }
  return (neg ? '−' : '') + out;
}
const SUP = (n: number) => String(n).replace('-', '⁻').replace(/\d/g, (c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c]);
const sci = (x: number, d = 3) => {
  if (!Number.isFinite(x)) return Number.isNaN(x) ? 'NaN' : x > 0 ? '+∞' : '−∞';
  if (x === 0) return '0';
  if (Number.isInteger(x) && Math.abs(x) < 1e15) return x.toLocaleString('fr-FR');
  const e = Math.floor(Math.log10(Math.abs(x)));
  if (e >= -3 && e <= 5) return fr(x, Math.max(0, d - Math.max(0, e)));
  const m = x / 10 ** e;
  return `${fr(m, d - 1)} × 10${SUP(e)}`;
};
function parseInput(t: string): number {
  const s = t.trim().replace(/\s/g, '').replace(',', '.').replace('−', '-').toLowerCase();
  if (s === 'pi' || s === 'π') return Math.PI;
  if (s === 'e') return Math.E;
  if (s === 'inf' || s === '+inf') return Infinity;
  if (s === '-inf') return -Infinity;
  if (s === 'nan') return NaN;
  const m = s.match(/^(-?\d+)\/(\d+)$/);
  if (m) return +m[1] / +m[2];
  return s === '' ? NaN : Number(s);
}
const ulpAt = (v: number, f: Fmt) => {
  const a = Math.abs(v);
  if (!Number.isFinite(a)) return NaN;
  if (a < minNormal(f)) return minSub(f);
  let e = Math.floor(Math.log2(a)); if (pow2(e) > a) e--; if (pow2(e + 1) <= a) e++;
  return pow2(e - f.M);
};

function experiments(f: Fmt) {
  const r = (x: number) => roundTo(x, f);
  const sum = r(r(0.1) + r(0.2)), third = r(0.3);
  let acc = 0; const t1 = r(0.1);
  for (let i = 0; i < 10000; i++) acc = r(acc + t1);
  const big = pow2(f.M + 1);
  const eps = pow2(-f.M);
  return [
    ['0,1 + 0,2 == 0,3 ?', sum === third ? 'oui' : `non : ${exactDecimal(sum).slice(0, 14)}… ≠ ${exactDecimal(third).slice(0, 14)}…`],
    [`1 + ε/2 avec ε = 2${SUP(-f.M)} = ${sci(eps)}`, r(1 + eps / 2) === 1 ? '1 : le petit terme disparaît' : sci(r(1 + eps / 2), 6)],
    ['0,1 ajouté 10 000 fois (attendu : 1 000)', `${fr(acc, acc < 100 ? 3 : 1)}${Math.abs(acc - 1000) > 50 ? ' : la somme cale' : ''}`],
    [`2${SUP(f.M + 1)} + 1 (au-delà, les entiers ne sont plus tous représentables)`, r(big + 1) === big ? `${sci(big, 8)} : le + 1 est perdu` : sci(r(big + 1), 8)],
    ['exp(12) ≈ 162 755', sci(r(Math.exp(12)), 4) + (!Number.isFinite(r(Math.exp(12))) ? ' : dépassement' : '')],
    ['1 / 3', exactDecimal(r(1 / 3)).slice(0, 22) + '…'],
  ] as [string, string][];
}

/** Floating-point numbers: sign, exponent and mantissa, rounding, and the range-versus-precision trade-off of each format. */
export default function Flottants() {
  const pal = usePalette();
  const [fk, setFk] = useState('f16');
  const f = FMTS.find((x) => x.key === fk)!;
  const [text, setText] = useState('0,1');
  const [bits, setBits] = useState<Bits | null>(null);
  const input = parseInput(text);
  const value = bits ? decode(bits, f) : roundTo(input, f);
  const b = bits ?? encode(value, f);
  const err = bits ? 0 : value - input;
  const ulp = ulpAt(value, f);
  useChallenge('max-f16', fk === 'f16' && !!bits && value === 65504);
  useChallenge('nan', !!bits && Number.isNaN(value));
  const exps = useMemo(() => experiments(f), [f]);
  const nbits = 1 + f.E + f.M;
  const flat = [b.s, ...Array.from({ length: f.E }, (_, i) => (b.e >> (f.E - 1 - i)) & 1), ...Array.from({ length: f.M }, (_, i) => (b.m >> (f.M - 1 - i)) & 1)];
  const toggle = (i: number) => {
    const nb = { ...b };
    if (i === 0) nb.s ^= 1;
    else if (i <= f.E) nb.e ^= 1 << (f.E - i);
    else nb.m ^= 1 << (f.M - (i - f.E));
    setBits(nb);
    setText(exactDecimal(decode(nb, f)).replace('−', '-'));
  };
  const changeFmt = (k: string) => { setFk(k); setBits(null); };
  const sub = b.e === 0 && b.m !== 0;
  useChallenge('subnormal', fk === 'bf16' && sub);
  const special = f.ieee ? b.e === 2 ** f.E - 1 : b.e === 2 ** f.E - 1 && b.m === 2 ** f.M - 1;
  const ref = useCanvas((ctx, W, H) => {
    ctx.fillStyle = pal.stage; ctx.fillRect(0, 0, W, H);
    // range-versus-precision map: x = log10 |x|, y = log10 of the relative spacing
    const pl = new Plot(ctx, W, H, pal, [-46, 40], [-8, 0.3], [48, 14, 14, 34]);
    pl.axes({ xt: [-45, -30, -15, 0, 15, 30], yt: [-8, -6, -4, -2, 0], xlabel: 'log₁₀ |x|', ylabel: 'écart relatif entre voisins (log₁₀)' });
    const cols: Record<string, string> = { f32: pal.blue, f16: pal.orange, bf16: pal.aqua, e4m3: pal.violet, e5m2: pal.magenta };
    const L2 = Math.log10(2);
    for (const g of FMTS) {
      const on = g.key === f.key, col = cols[g.key];
      const xa = Math.log10(minSub(g)), xb = Math.log10(minNormal(g)), xc = Math.log10(maxFinite(g));
      const top = -g.M * L2, bot = -(g.M + 1) * L2;
      // normal numbers: the relative gap between neighbours stays between 2^-(M+1) and 2^-M (a narrow band)
      pl.ctx.fillStyle = col; pl.ctx.globalAlpha = on ? 0.55 : 0.22;
      pl.ctx.fillRect(pl.X(xb), pl.Y(top), pl.X(xc) - pl.X(xb), Math.max(3, pl.Y(bot) - pl.Y(top)));
      pl.ctx.globalAlpha = 1;
      // subnormal numbers: fixed absolute gap, so the relative gap grows up to 1
      pl.line([xa, xb], [0, top], col, on ? 2.5 : 1.2, on ? [] : [4, 3]);
      pl.text(g.name, xb + 0.8, top + 0.08, col, 'left', 'bottom', 11.5, on);
      if (on) {
        pl.vline(xc, col, 1, [2, 3]);
        pl.vline(xb, col, 1, [2, 3]);
        pl.text(`max ${sci(maxFinite(g), 3)}`, xc + 0.5, 0.1, col, 'left', 'top', 11);
        pl.text(`plus petit normal ${sci(minNormal(g), 2)}`, xb - 0.5, -7.75, col, 'right', 'middle', 11);
      }
    }
    if (Number.isFinite(value) && value !== 0) pl.dot(Math.log10(Math.abs(value)), Math.log10(ulp / Math.abs(value)), pal.ink, 6, '#fff');
  }, [pal, f, value, ulp]);
  const near = Number.isFinite(value) ? [value - ulp, value, value + ulp] : [];
  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.8rem' }}>
        <div className="controls" style={{ background: 'var(--paper)' }}>
          <Seg value={fk} onChange={changeFmt} options={FMTS.map((g) => [g.key, g.name] as [string, string])} />
          <div className="ctl">
            <label htmlFor="flt-in"><span>Nombre à représenter (essaie 0,1 ; 1/3 ; 65504 ; 1e-8 ; pi)</span></label>
            <input id="flt-in" className="lab-input" value={text} onChange={(e) => { setText(e.target.value); setBits(null); }} inputMode="decimal" />
          </div>
          <div>
            <div className="small muted" style={{ marginBottom: '.3rem' }}>Les {nbits} bits : clique pour en basculer un</div>
            <div className="bitrow" role="group" aria-label="Bits du nombre">
              {flat.map((v, i) => {
                const kind = i === 0 ? 'signe' : i <= f.E ? 'exposant' : 'mantisse';
                const col = i === 0 ? pal.magenta : i <= f.E ? pal.blue : pal.orange;
                return <button key={i} type="button" onClick={() => toggle(i)} aria-label={`bit ${i + 1}, ${kind}, vaut ${v}`}
                  style={{ background: `color-mix(in srgb, ${col} ${v ? 55 : 12}%, var(--paper))`, width: nbits > 20 ? '1.25rem' : undefined, fontSize: nbits > 20 ? 12 : undefined }}>{v}</button>;
              })}
            </div>
            <Legend items={[[pal.magenta, '1 bit de signe'], [pal.blue, `${f.E} bits d'exposant (biais ${f.bias})`], [pal.orange, `${f.M} bits de mantisse`]]} />
          </div>
          <Readout>
            {special ? <>Exposant tout à 1 : <b>{Number.isNaN(value) ? 'NaN' : value > 0 ? '+∞' : '−∞'}</b>{!f.ieee && ' (ce format n\'a pas d\'infini)'}</> : sub ? (
              <>Nombre <b>sous-normal</b> : (−1)<sup>{b.s}</sup> × 0,{b.m.toString(2).padStart(f.M, '0')}₂ × 2<sup>{1 - f.bias}</sup></>
            ) : b.e === 0 ? <>Zéro (exposant et mantisse nuls), signe {b.s ? '−' : '+'}</> : (
              <>(−1)<sup>{b.s}</sup> × 1,{b.m.toString(2).padStart(f.M, '0')}₂ × 2<sup>{b.e} − {f.bias} = {b.e - f.bias}</sup></>
            )}<br />
            valeur stockée exacte : <b style={{ wordBreak: 'break-all' }}>{exactDecimal(value)}</b><br />
            {!bits && Number.isFinite(input) && <>erreur d'arrondi : {sci(err, 3)}{input !== 0 && Number.isFinite(value) ? `, soit ${sci(Math.abs(err / input) * 100, 2)} %` : ''}<br /></>}
            {Number.isFinite(value) && <>voisins : {near.map((x) => sci(x, 7)).join(' ; ')} (écart {sci(ulp, 3)})</>}
          </Readout>
        </div>
        <Stage height={330}>
          <canvas ref={ref} style={{ width: '100%', height: '100%', display: 'block' }} aria-label="Plage et précision des formats flottants" />
        </Stage>
        <p className="small muted" style={{ margin: 0 }}>Chaque bande est un format : sa largeur est la plage des nombres normaux, sa hauteur l'écart relatif entre deux voisins. La pente à gauche : les sous-normaux, de plus en plus imprécis. Le point noir : ton nombre en {f.name}.</p>
      </div>
      <Controls>
        <h3>{f.name}</h3>
        <Readout>
          plus grand nombre fini : <b>{sci(maxFinite(f), 4)}</b><br />
          plus petit normal : <b>{sci(minNormal(f), 3)}</b><br />
          plus petit sous-normal : {sci(minSub(f), 3)}<br />
          ε machine (écart après 1) : <b>{sci(pow2(-f.M), 3)}</b>, environ {fr(f.M * Math.log10(2) + 1, 1)} chiffres décimaux<br />
          Usage : {f.use}.
        </Readout>
        <h3>Expériences en {f.name}</h3>
        <div className="table-wrap"><table className="small"><tbody>
          {exps.map(([q, a]) => <tr key={q}><td>{q}</td><td><b>{a}</b></td></tr>)}
        </tbody></table></div>
      </Controls>
    </div>
  );
}
