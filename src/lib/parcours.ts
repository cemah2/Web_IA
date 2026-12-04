import { order, byKey, checkpoints, url, chapterUrl, type Chapter } from './data';

export interface Stop {
  repo: 'ia' | 'maths'; id: string; title: string; href: string; part: string; kind: 'chapter' | 'checkpoint' | 'special'; ch?: Chapter; hours?: number | null;
}

const PART_NAMES: Record<string, string> = {
  '0': 'Prérequis et remise à niveau', I: 'Fondations', II: 'Concepts', III: 'ML classique', IV: 'Réseaux', V: 'Architectures',
  VI: 'Génératif et RL', VII: 'Bonus', fin: 'Projets de fin',
};

export const stops: Stop[] = order.map((o) => {
  const key = `${o.repo}-${o.id.toLowerCase()}`;
  const ch = byKey.get(key);
  if (ch && ch.kind === 'chapter') return { repo: o.repo, id: o.id, title: ch.title, href: chapterUrl(ch), part: ch.part, kind: 'chapter', ch, hours: ch.hours };
  if (o.repo === 'ia' && checkpoints[o.id]) {
    const cp = checkpoints[o.id];
    return { repo: 'ia', id: o.id, title: cp.title.replace(/^Checkpoint [IVX]+ — /, 'Checkpoint : '), href: cp.github, part: o.id === 'PF' ? 'fin' : cp.part, kind: 'checkpoint' };
  }
  if (ch) {
    const part = ch.part === '?' ? (o.id === 'PS' ? 'fin' : '0') : ch.part;
    return { repo: o.repo, id: o.id, title: ch.title, href: ch.github, part, kind: ch.kind, hours: ch.hours };
  }
  return { repo: o.repo, id: o.id, title: o.id, href: url('parcours/'), part: 'fin', kind: 'special' };
});

/** Stops grouped by part, in study order. */
export function groups() {
  const out: { part: string; name: string; stops: Stop[] }[] = [];
  for (const s of stops) {
    const last = out[out.length - 1];
    if (last && last.part === s.part) last.stops.push(s);
    else out.push({ part: s.part, name: PART_NAMES[s.part] ?? s.part, stops: [s] });
  }
  // merge consecutive groups with the same part (a checkpoint can sit between)
  return out.reduce((acc, g) => {
    const prev = acc[acc.length - 1];
    if (prev && prev.part === g.part) prev.stops.push(...g.stops); else acc.push(g);
    return acc;
  }, [] as typeof out);
}

export { PART_NAMES };
