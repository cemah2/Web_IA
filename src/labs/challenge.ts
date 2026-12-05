// « Défis » : goals that a lab checks by itself. A lab calls useChallenge(id, condition); when the condition becomes
// true, the challenge is stored in this browser (atlas-challenges-<slug>) and the page's list is told.
import { createContext, useContext, useEffect } from 'react';

export const LabSlug = createContext('');
const key = (slug: string) => `atlas-challenges-${slug}`;

export function readDone(slug: string): Record<string, number> {
  try { return JSON.parse(localStorage.getItem(key(slug)) || '{}'); } catch { return {}; }
}
export function markDone(slug: string, id: string) {
  const done = readDone(slug);
  if (done[id]) return;
  done[id] = Date.now();
  try { localStorage.setItem(key(slug), JSON.stringify(done)); } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent('atlas-challenge', { detail: { slug, id } }));
}
/** Mark the challenge `id` of the current lab as done as soon as `condition` is true. */
export function useChallenge(id: string, condition: boolean) {
  const slug = useContext(LabSlug);
  useEffect(() => { if (condition && slug) markDone(slug, id); }, [condition, slug, id]);
}
