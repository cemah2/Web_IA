import { useEffect, useState } from 'react';

// Share a lab's settings by link. The state is read from the lab's own controls (tabs and button groups, menus,
// check boxes, sliders, text fields), in the order of the page, and written in the address after « #r= ».
// Opening such a link replays it: tabs and menus first (they decide which other controls exist), then the rest.

type State = { g: number[]; s: string[]; c: boolean[]; r: string[]; t: string[] };

const groups = (root: Element) => [...root.querySelectorAll('.seg')].filter((g) => g.querySelector('[aria-pressed]')) as HTMLElement[];
const pick = (root: Element, sel: string) => [...root.querySelectorAll(sel)] as HTMLInputElement[];
const ranges = (root: Element) => pick(root, 'input[type=range]');
const checks = (root: Element) => pick(root, 'input[type=checkbox]');
const texts = (root: Element) => pick(root, 'input.lab-input');
const selects = (root: Element) => [...root.querySelectorAll('select')] as HTMLSelectElement[];

function capture(root: Element): State {
  return {
    g: groups(root).map((g) => [...g.querySelectorAll('button')].findIndex((b) => b.getAttribute('aria-pressed') === 'true')),
    s: selects(root).map((x) => x.value),
    c: checks(root).map((x) => x.checked),
    r: ranges(root).map((x) => x.value),
    t: texts(root).map((x) => x.value.slice(0, 200)),
  };
}
const setNative = (el: HTMLInputElement | HTMLSelectElement, v: string, ev: string) => {
  const proto = el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(el, v);
  el.dispatchEvent(new Event(ev, { bubbles: true }));
};
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function restore(root: Element, st: State) {
  for (let pass = 0; pass < 4; pass++) {
    let changed = false;
    groups(root).forEach((g, i) => {
      const want = st.g[i];
      if (want === undefined || want < 0) return;
      const b = g.querySelectorAll('button')[want] as HTMLButtonElement | undefined;
      if (b && b.getAttribute('aria-pressed') !== 'true') { b.click(); changed = true; }
    });
    await wait(120);
    selects(root).forEach((x, i) => { const v = st.s[i]; if (v !== undefined && x.value !== v && [...x.options].some((o) => o.value === v)) { setNative(x, v, 'change'); changed = true; } });
    await wait(120);
    checks(root).forEach((x, i) => { const v = st.c[i]; if (v !== undefined && x.checked !== v) { x.click(); changed = true; } });
    await wait(80);
    ranges(root).forEach((x, i) => { const v = st.r[i]; if (v !== undefined && x.value !== v) { setNative(x, v, 'input'); changed = true; } });
    texts(root).forEach((x, i) => { const v = st.t[i]; if (v !== undefined && x.value !== v) { setNative(x, v, 'input'); changed = true; } });
    await wait(150);
    if (!changed) break;
  }
}

const encode = (st: State) => btoa(unescape(encodeURIComponent(JSON.stringify(st)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const decode = (s: string): State => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/')))));

export default function ShareState() {
  const [msg, setMsg] = useState('');
  useEffect(() => {
    const m = location.hash.match(/[#&]r=([\w-]+)/);
    if (!m) return;
    let st: State;
    try { st = decode(m[1]); } catch { return; }
    let tries = 0;
    const id = setInterval(async () => {
      const root = document.querySelector('.lab-root');
      if (root && root.querySelector('.controls, input, select')) {
        clearInterval(id);
        await wait(400);
        await restore(root, st);
        setMsg('Réglage du lien partagé appliqué.');
      } else if (++tries > 100) clearInterval(id);
    }, 100);
    return () => clearInterval(id);
  }, []);
  const share = async () => {
    const root = document.querySelector('.lab-root');
    if (!root) return;
    const link = `${location.origin}${location.pathname}#r=${encode(capture(root))}`;
    history.replaceState(null, '', link);
    try { await navigator.clipboard.writeText(link); setMsg('Lien copié : il rouvre ce lab avec les mêmes réglages.'); }
    catch { setMsg('Lien prêt dans la barre d\'adresse : copie-le pour le partager.'); }
  };
  return (
    <div className="share-state">
      <button type="button" className="lab-btn" onClick={share}>Copier le lien de ce réglage</button>
      <span className="small muted" role="status" aria-live="polite">{msg || 'Curseurs, menus, cases et onglets ; pas les points placés à la main ni les tirages au hasard.'}</span>
    </div>
  );
}
