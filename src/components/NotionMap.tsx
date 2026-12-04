import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
// @ts-ignore no types
import { forceSimulation, forceLink, forceManyBody, forceY, forceZ } from 'd3-force-3d';
import { Scene } from '../labs/three-common';
import { usePalette, Seg } from '../labs/ui';

type N = { id: string; label: string; repo: 'ia' | 'maths'; part: string; teaches: string[]; rank: number; href: string; title: string; x?: number; y?: number; z?: number; fx?: number };
type Lk = { source: any; target: any; notion: string; prepares?: boolean };

export default function NotionMap({ nodes: nodes0, links: links0 }: { nodes: N[]; links: Lk[] }) {
  const pal = usePalette();
  const [sel, setSel] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [mode, setMode] = useState<'avant' | 'apres'>('avant');
  const [filter, setFilter] = useState<'all' | 'ia' | 'maths'>('all');

  const { nodes, links } = useMemo(() => {
    const ns = nodes0.map((n) => ({ ...n, fx: (n.rank - 50) * 0.16 }));
    const ls = links0.map((l) => ({ ...l }));
    const sim = forceSimulation(ns, 3)
      .force('link', forceLink(ls).id((d: any) => d.id).distance(1.5).strength(0.03))
      .force('charge', forceManyBody().strength(-1.2).distanceMax(4))
      .force('y', forceY(0).strength(0.8))
      .force('z', forceZ((d: any) => (d.repo === 'maths' ? 1.8 : -1.8)).strength(0.5))
      .stop();
    for (let i = 0; i < 260; i++) sim.tick();
    return { nodes: ns, links: ls };
  }, [nodes0, links0]);

  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const related = useMemo(() => {
    if (!sel) return null;
    const set = new Set<string>([sel]);
    const stack = [sel];
    while (stack.length) {
      const cur = stack.pop()!;
      for (const l of links) {
        const s = l.source.id ?? l.source, t = l.target.id ?? l.target;
        const [from, to] = mode === 'avant' ? [t, s] : [s, t];
        if (from === cur && !set.has(to)) { set.add(to); stack.push(to); }
      }
    }
    return set;
  }, [sel, mode, links]);

  const visible = (n: N) => filter === 'all' || n.repo === filter;
  const lineGeo = useMemo(() => {
    const pos: number[] = [], col: number[] = [];
    const ci = new THREE.Color(pal.blue), cm = new THREE.Color(pal.aqua), co = new THREE.Color(pal.orange), dim = new THREE.Color(pal.rule2);
    for (const l of links) {
      const a = l.source, b = l.target;
      if (!visible(a) || !visible(b)) continue;
      const on = related ? related.has(a.id) && related.has(b.id) : true;
      const c = !related ? (a.repo === 'maths' ? cm : ci) : on ? co : dim;
      if (related && !on) continue;
      pos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  }, [links, related, pal, filter]);

  const s = sel ? byId.get(sel) : null;
  const relList = related ? [...related].filter((x) => x !== sel).map((x) => byId.get(x)!).sort((a, b) => a.rank - b.rank) : [];

  return (
    <div className="lab-grid">
      <div className="lab-stage" style={{ height: '74vh', minHeight: 520 }}>
        <Scene pal={pal} camera={[0, -17, 3.5]} onPointerMissed={() => setSel(null)}>
          <lineSegments geometry={lineGeo}><lineBasicMaterial vertexColors transparent opacity={related ? 0.9 : 0.28} /></lineSegments>
          {nodes.filter(visible).map((n) => {
            const on = !related || related.has(n.id);
            const c = n.repo === 'maths' ? pal.aqua : pal.blue;
            return (
              <group key={n.id} position={[n.x!, n.y!, n.z!]}>
                <mesh onClick={(e) => { e.stopPropagation(); setSel(n.id); }} onPointerOver={(e) => { e.stopPropagation(); setHover(n.id); document.body.style.cursor = 'pointer'; }} onPointerOut={() => { setHover(null); document.body.style.cursor = ''; }}>
                  {n.repo === 'maths' ? <sphereGeometry args={[sel === n.id ? 0.26 : 0.16, 16, 12]} /> : <boxGeometry args={sel === n.id ? [0.4, 0.4, 0.4] : [0.26, 0.26, 0.26]} />}
                  <meshStandardMaterial color={sel === n.id ? pal.orange : c} transparent opacity={on ? 1 : 0.15} emissive={sel === n.id ? pal.orange : '#000'} emissiveIntensity={0.3} />
                </mesh>
                {on && (
                  <Html center zIndexRange={[10, 0]} style={{ transform: 'translateY(-14px)', pointerEvents: 'none' }}><span className="lab-label" style={{ fontSize: hover === n.id || sel === n.id ? 13 : 10, fontWeight: hover === n.id || sel === n.id ? 700 : 500, opacity: hover === n.id || sel === n.id || related ? 1 : 0.75 }}>{n.label.split(' · ')[0]}{hover === n.id || sel === n.id ? ` · ${n.title}` : ''}</span></Html>
                )}
              </group>
            );
          })}
        </Scene>
        <div className="stage-overlay">De gauche à droite : l'ordre du parcours. Sphères : maths ; cubes : IA.</div>
        <div className="stage-hint">Clique un chapitre · glisse pour tourner</div>
      </div>
      <aside className="controls">
        <Seg label="Afficher" value={filter} options={[['all', 'Les deux'], ['maths', 'Maths'], ['ia', 'IA']]} onChange={setFilter} />
        <Seg label="Pour le chapitre choisi" value={mode} options={[['avant', 'Tout ce qu\'il faut avant'], ['apres', 'Tout ce qui en dépend']]} onChange={setMode} />
        {s ? (
          <div className="readout">
            <b style={{ fontSize: '1.05rem' }}>{s.label}</b>
            <p style={{ margin: '.3rem 0' }}><a href={s.href}>Ouvrir le chapitre</a></p>
            <p className="small" style={{ margin: '.3rem 0' }}>{mode === 'avant' ? `${relList.length} chapitres en amont, directement ou non :` : `${relList.length} chapitres s'en servent ensuite :`}</p>
            <ol style={{ margin: 0, paddingLeft: '1.1rem', maxHeight: '18rem', overflow: 'auto' }} className="small">
              {relList.map((n) => <li key={n.id}><button className="lab-btn" style={{ border: 0, padding: 0, background: 'none', color: 'var(--blue)', textAlign: 'left' }} onClick={() => setSel(n.id)}>{n.label}</button></li>)}
            </ol>
          </div>
        ) : (
          <div className="readout">Clique sur un chapitre pour allumer tous ses prérequis (ou tout ce qui en dépend), en remontant la chaîne jusqu'au bout.</div>
        )}
        <p className="small muted" style={{ margin: 0 }}>Les liens viennent des prérequis déclarés dans les syllabus des deux dépôts, plus le lien « prépare » entre un chapitre de maths et le chapitre d'IA qui le suit.</p>
      </aside>
    </div>
  );
}
