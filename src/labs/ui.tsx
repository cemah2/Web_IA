import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

export type Palette = {
  paper: string; paper2: string; ink: string; ink2: string; ink3: string; rule: string; rule2: string; stage: string;
  blue: string; orange: string; aqua: string; yellow: string; violet: string; magenta: string; good: string; bad: string; margin: string;
  dark: boolean;
};

function readPalette(): Palette {
  const s = getComputedStyle(document.documentElement);
  const v = (n: string) => s.getPropertyValue(`--${n}`).trim() || '#888';
  return {
    paper: v('paper'), paper2: v('paper-2'), ink: v('ink'), ink2: v('ink-2'), ink3: v('ink-3'), rule: v('rule'), rule2: v('rule-2'),
    stage: v('stage'), blue: v('blue'), orange: v('orange'), aqua: v('aqua'), yellow: v('yellow'), violet: v('violet'),
    magenta: v('magenta'), good: v('good'), bad: v('bad'), margin: v('margin'),
    dark: document.documentElement.dataset.theme === 'dark',
  };
}

/** The colours of the current theme, updated when the reader switches theme. */
export function usePalette(): Palette {
  const [p, setP] = useState<Palette>(() => (typeof document === 'undefined' ? ({} as Palette) : readPalette()));
  useEffect(() => {
    const on = () => setP(readPalette());
    window.addEventListener('atlas-theme', on);
    return () => window.removeEventListener('atlas-theme', on);
  }, []);
  return p;
}

export function useReducedMotion() {
  const [r, setR] = useState(false);
  useEffect(() => {
    const m = matchMedia('(prefers-reduced-motion: reduce)');
    setR(m.matches);
    const on = () => setR(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return r;
}

export const fr = (x: number, d = 2) => {
  if (!Number.isFinite(x)) return x > 0 ? '+∞' : x < 0 ? '−∞' : '—';
  const s = x.toFixed(d).replace('.', ',');
  return x < 0 ? '−' + s.slice(1) : s;
};

export function Slider(props: { label: ReactNode; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; format?: (v: number) => string; disabled?: boolean }) {
  const { label, value, min, max, step = 0.01, onChange, format = (v) => fr(v, 2), disabled } = props;
  const id = useMemo(() => 's' + Math.random().toString(36).slice(2, 8), []);
  return (
    <div className="ctl">
      <label htmlFor={id}><span>{label}</span><output htmlFor={id}>{format(value)}</output></label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={(e) => onChange(parseFloat(e.target.value))} />
    </div>
  );
}

export function Seg<T extends string>(props: { label?: ReactNode; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="ctl">
      {props.label && <span className="lbl">{props.label}</span>}
      <div className="seg" role="group">
        {props.options.map(([v, l]) => (
          <button key={v} type="button" aria-pressed={props.value === v} onClick={() => props.onChange(v)}>{l}</button>
        ))}
      </div>
    </div>
  );
}

export function Select<T extends string>(props: { label: ReactNode; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  const id = useMemo(() => 'sel' + Math.random().toString(36).slice(2, 8), []);
  return (
    <div className="ctl">
      <label htmlFor={id}><span>{props.label}</span></label>
      <select id={id} value={props.value} onChange={(e) => props.onChange(e.target.value as T)}>
        {props.options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
}

export function Check(props: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="ctl" style={{ display: 'flex', gap: '.5rem', alignItems: 'center', cursor: 'pointer', color: 'var(--ink-2)' }}>
      <input type="checkbox" checked={props.checked} onChange={(e) => props.onChange(e.target.checked)} style={{ accentColor: 'var(--orange)' }} />
      <span>{props.label}</span>
    </label>
  );
}

export function Btn(props: { children: ReactNode; onClick: () => void; primary?: boolean; disabled?: boolean; title?: string }) {
  return <button type="button" className={`lab-btn${props.primary ? ' primary' : ''}`} onClick={props.onClick} disabled={props.disabled} title={props.title}>{props.children}</button>;
}

export function Readout({ children }: { children: ReactNode }) {
  return <div className="readout">{children}</div>;
}

export function Legend({ items }: { items: [string, string, ('solid' | 'dash')?][] }) {
  return (
    <div className="legend">
      {items.map(([c, l, s]) => (
        <span key={l}><i style={{ background: s === 'dash' ? `repeating-linear-gradient(90deg, ${c} 0 4px, transparent 4px 7px)` : c }} />{l}</span>
      ))}
    </div>
  );
}

export function Controls({ children }: { children: ReactNode }) {
  return <aside className="controls">{children}</aside>;
}

export function Stage({ children, height = 520, overlay, hint }: { children: ReactNode; height?: number | string; overlay?: ReactNode; hint?: ReactNode }) {
  return (
    <div className="lab-stage" style={{ height }}>
      {children}
      {overlay && <div className="stage-overlay">{overlay}</div>}
      {hint && <div className="stage-hint">{hint}</div>}
    </div>
  );
}

/** requestAnimationFrame loop while `running` is true. */
export function useLoop(running: boolean, fn: (dt: number) => void) {
  const f = useRef(fn);
  f.current = fn;
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let last = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      f.current(dt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running]);
}

/** A 2D canvas sized to its container, with device-pixel-ratio handled. */
export function useCanvas(draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, deps: unknown[]) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ro = new ResizeObserver(() => {
      const r = c.getBoundingClientRect();
      setSize({ w: r.width, h: r.height });
    });
    ro.observe(c);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const c = ref.current;
    if (!c || !size.w) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(size.w * dpr);
    c.height = Math.round(size.h * dpr);
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(ctx, size.w, size.h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, ...deps]);
  return ref;
}

/** Seeded random generator (mulberry32) and a standard normal sampler. */
export function rng(seed = 1) {
  let a = seed >>> 0;
  const u = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const n = () => {
    let x = 0, y = 0;
    while (x === 0) x = u();
    y = u();
    return Math.sqrt(-2 * Math.log(x)) * Math.cos(2 * Math.PI * y);
  };
  return { u, n };
}

/** Keyboard access to a grid drawn on a canvas: arrows move a focus cell, Enter or Space activates it. */
export function useGridKeys(rows: number, cols: number, onActivate: (r: number, c: number, e: React.KeyboardEvent) => void) {
  const [cell, setCell] = useState<[number, number]>([0, 0]);
  const [focused, setFocused] = useState(false);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const [r, c] = cell;
    const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
    if (moves[e.key]) { e.preventDefault(); setCell([Math.max(0, Math.min(rows - 1, r + moves[e.key][0])), Math.max(0, Math.min(cols - 1, c + moves[e.key][1]))]); }
    else if (e.key === 'Enter' || e.key === ' ' || e.key === '+' || e.key === '-' || e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); onActivate(r, c, e); }
  };
  return { cell: focused ? cell : null, props: { tabIndex: 0, onKeyDown, onFocus: () => setFocused(true), onBlur: () => setFocused(false) } };
}
