import { Component, Suspense, lazy, useEffect, useMemo, type ReactNode } from 'react';
import { loaders } from './loaders';
import { LabSlug } from './challenge';

class Boundary extends Component<{ children: ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  render() {
    if (this.state.err) {
      return (
        <div className="lab-loading" role="alert">
          <div style={{ maxWidth: '40ch', textAlign: 'center' }}>
            <p><b>Ce lab n'a pas pu démarrer.</b></p>
            <p className="small">Il demande WebGL : vérifie que l'accélération matérielle est activée dans ton navigateur, puis recharge la page.</p>
            <p className="small muted">{String(this.state.err.message).slice(0, 160)}</p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function LabHost({ slug }: { slug: string }) {
  const Comp = useMemo(() => (loaders[slug] ? lazy(loaders[slug]) : null), [slug]);
  // Screen readers: a drawn chart with a description is an image; the description is its aria-label.
  useEffect(() => {
    const root = document.querySelector('.lab-root');
    if (!root) return;
    const tag = () => root.querySelectorAll('canvas[aria-label]:not([role]):not([tabindex])').forEach((c) => c.setAttribute('role', 'img'));
    tag();
    const mo = new MutationObserver(tag);
    mo.observe(root, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);
  if (!Comp) return <div className="lab-loading">Lab introuvable.</div>;
  return (
    <Boundary>
      <LabSlug.Provider value={slug}>
        <Suspense fallback={<div className="lab-loading">Chargement du lab…</div>}>
          <Comp />
        </Suspense>
      </LabSlug.Provider>
    </Boundary>
  );
}
