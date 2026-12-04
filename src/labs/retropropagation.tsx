import { useMemo, useState } from 'react';
import { Btn, Controls, Legend, Readout, Seg, Slider, Stage, fr, usePalette } from './ui';

type Loss = 'mse' | 'bce';
type Node = { id: string; label: string; x: number; y: number; op: string; local?: string };

const sig = (z: number) => 1 / (1 + Math.exp(-z));

export default function Retropropagation() {
  const pal = usePalette();
  const [loss, setLoss] = useState<Loss>('mse');
  const [x, setX] = useState(1.5);
  const [w, setW] = useState(0.8);
  const [b, setB] = useState(-0.4);
  const [y, setY] = useState(1);
  const [eta, setEta] = useState(0.5);
  const [step, setStep] = useState(0);
  const [history, setHistory] = useState<number[]>([]);

  const nodes: Node[] = loss === 'mse'
    ? [
      { id: 'x', label: 'x', x: 60, y: 70, op: 'entrée' }, { id: 'w', label: 'w', x: 60, y: 170, op: 'poids' },
      { id: 'b', label: 'b', x: 230, y: 270, op: 'biais' }, { id: 'y', label: 'y', x: 570, y: 290, op: 'cible' },
      { id: 'm', label: 'm = w·x', x: 230, y: 120, op: '×', local: '∂m/∂w = x, ∂m/∂x = w' },
      { id: 'z', label: 'z = m + b', x: 400, y: 170, op: '+', local: '∂z/∂m = 1, ∂z/∂b = 1' },
      { id: 'a', label: 'a = σ(z)', x: 570, y: 170, op: 'σ', local: '∂a/∂z = σ(z)(1 − σ(z))' },
      { id: 'd', label: 'e = a − y', x: 740, y: 230, op: '−', local: '∂e/∂a = 1, ∂e/∂y = −1' },
      { id: 'L', label: 'L = e²', x: 900, y: 230, op: '²', local: '∂L/∂e = 2e' },
    ]
    : [
      { id: 'x', label: 'x', x: 60, y: 70, op: 'entrée' }, { id: 'w', label: 'w', x: 60, y: 170, op: 'poids' },
      { id: 'b', label: 'b', x: 230, y: 270, op: 'biais' }, { id: 'y', label: 'y', x: 570, y: 290, op: 'cible' },
      { id: 'm', label: 'm = w·x', x: 230, y: 120, op: '×', local: '∂m/∂w = x, ∂m/∂x = w' },
      { id: 'z', label: 'z = m + b', x: 400, y: 170, op: '+', local: '∂z/∂m = 1, ∂z/∂b = 1' },
      { id: 'L', label: 'L = BCE(z, y)', x: 740, y: 200, op: 'BCE', local: '∂L/∂z = σ(z) − y (sur le logit)' },
    ];
  const edges: [string, string][] = loss === 'mse'
    ? [['x', 'm'], ['w', 'm'], ['m', 'z'], ['b', 'z'], ['z', 'a'], ['a', 'd'], ['y', 'd'], ['d', 'L']]
    : [['x', 'm'], ['w', 'm'], ['m', 'z'], ['b', 'z'], ['z', 'L'], ['y', 'L']];

  const vals = useMemo(() => {
    const m = w * x, z = m + b, a = sig(z), e = a - y;
    const L = loss === 'mse' ? e * e : -(y * Math.log(Math.max(1e-12, a)) + (1 - y) * Math.log(Math.max(1e-12, 1 - a)));
    const v: Record<string, number> = { x, w, b, y, m, z, a, d: e, L };
    const g: Record<string, number> = { L: 1 };
    if (loss === 'mse') {
      g.d = 2 * e; g.a = g.d; g.y = -g.d; g.z = g.a * a * (1 - a);
    } else {
      g.z = a - y; g.y = -z; // ∂L/∂y = −z for BCE on logits
    }
    g.m = g.z; g.b = g.z; g.w = g.m * x; g.x = g.m * w;
    return { v, g };
  }, [x, w, b, y, loss]);

  const fwdOrder = loss === 'mse' ? ['x', 'w', 'b', 'y', 'm', 'z', 'a', 'd', 'L'] : ['x', 'w', 'b', 'y', 'm', 'z', 'L'];
  const bwdOrder = loss === 'mse' ? ['L', 'd', 'a', 'y', 'z', 'm', 'b', 'w', 'x'] : ['L', 'z', 'y', 'm', 'b', 'w', 'x'];
  const total = fwdOrder.length + bwdOrder.length;
  const shownF = new Set(fwdOrder.slice(0, Math.min(step, fwdOrder.length)));
  const shownB = new Set(bwdOrder.slice(0, Math.max(0, step - fwdOrder.length)));
  const current = step === 0 ? null : step <= fwdOrder.length ? fwdOrder[step - 1] : bwdOrder[step - fwdOrder.length - 1];
  const phase = step === 0 ? 'prêt' : step <= fwdOrder.length ? 'passe avant' : 'passe arrière';
  const byId = Object.fromEntries(nodes.map((n) => [n.id, n]));
  const W = 1000, H = 340, bw = 132, bh = 62;

  const descend = () => {
    const gw = vals.g.w, gb = vals.g.b;
    setHistory((h) => [...h.slice(-29), vals.v.L]);
    setW((v) => v - eta * gw);
    setB((v) => v - eta * gb);
    setStep(total);
  };

  const explain = (() => {
    if (!current) return 'Appuie sur « pas suivant » : la passe avant calcule chaque nœud à partir de ses entrées.';
    const n = byId[current];
    if (step <= fwdOrder.length) return `${n.label} : ${fr(vals.v[current], 4)}`;
    if (current === 'L') return '∂L/∂L = 1 : on part de la sortie.';
    const outs = edges.filter(([a]) => a === current).map(([, t]) => t);
    return `∂L/∂${current} = ${outs.map((t) => `∂L/∂${t} · ∂${t}/∂${current}`).join(' + ')} = ${fr(vals.g[current], 4)}`;
  })();

  return (
    <div className="lab-grid">
      <div style={{ display: 'grid', gap: '.8rem' }}>
        <Stage height={380} overlay={<>Étape {step} sur {total} · {phase}</>}>
          <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: '100%' }} role="img" aria-label="Graphe de calcul d'un neurone et de sa loss">
            <defs>
              <marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill={pal.ink3} /></marker>
            </defs>
            {edges.map(([a, t]) => {
              const A = byId[a], B = byId[t];
              const x1 = A.x + bw / 2, y1 = A.y, x2 = B.x - bw / 2, y2 = B.y;
              const back = shownB.has(a);
              return (
                <g key={a + t}>
                  <path d={`M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2 - 4},${y2}`} fill="none" stroke={pal.ink3} strokeWidth={1.6} markerEnd="url(#arr)" />
                  {back && <path d={`M${x2 - 4},${y2 + 7} C${(x1 + x2) / 2},${y2 + 7} ${(x1 + x2) / 2},${y1 + 7} ${x1},${y1 + 7}`} fill="none" stroke={pal.orange} strokeWidth={2.4} strokeDasharray="6 4" />}
                </g>
              );
            })}
            {nodes.map((n) => {
              const isCur = current === n.id;
              const f = shownF.has(n.id), g = shownB.has(n.id);
              return (
                <g key={n.id} transform={`translate(${n.x - bw / 2},${n.y - bh / 2})`}>
                  <rect width={bw} height={bh} rx={10} fill={pal.paper} stroke={isCur ? (g ? pal.orange : pal.blue) : pal.rule2} strokeWidth={isCur ? 3 : 1.4} />
                  <text x={bw / 2} y={19} textAnchor="middle" fontSize={14} fontWeight={700} fill={pal.ink}>{n.label}</text>
                  <text x={bw / 2} y={38} textAnchor="middle" fontSize={13} fill={pal.blue} fontWeight={600}>{f ? fr(vals.v[n.id], 3) : ' '}</text>
                  <text x={bw / 2} y={55} textAnchor="middle" fontSize={12.5} fill={pal.orange} fontWeight={700}>{g ? `∂L/∂${n.id} = ${fr(vals.g[n.id], 3)}` : ''}</text>
                </g>
              );
            })}
          </svg>
        </Stage>
        <Readout><b>{phase === 'passe arrière' ? 'Règle de la chaîne' : 'Calcul'}</b> : {explain}{current && byId[current]?.local && step > fwdOrder.length ? <><br /><span className="muted">dérivées locales : {byId[current].local}</span></> : null}</Readout>
        <Legend items={[[pal.blue, 'valeurs (passe avant)'], [pal.orange, 'gradients (passe arrière)', 'dash']]} />
      </div>
      <Controls>
        <Seg label="Loss" value={loss} options={[['mse', 'Erreur quadratique'], ['bce', 'Cross-entropy sur le logit']]} onChange={(v) => { setLoss(v); setStep(0); }} />
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <Btn primary onClick={() => setStep((s) => Math.min(total, s + 1))} disabled={step >= total}>Pas suivant</Btn>
          <Btn onClick={() => setStep(total)}>Tout calculer</Btn>
          <Btn onClick={() => setStep(0)}>Effacer</Btn>
        </div>
        <Slider label="x (entrée)" value={x} min={-3} max={3} onChange={setX} />
        <Slider label="w (poids)" value={w} min={-6} max={6} onChange={setW} />
        <Slider label="b (biais)" value={b} min={-4} max={4} onChange={setB} />
        <Seg label="y (cible)" value={String(y) as '0' | '1'} options={[['0', '0'], ['1', '1']]} onChange={(v) => setY(Number(v))} />
        <Slider label="η (learning rate)" value={eta} min={0.05} max={3} onChange={setEta} />
        <Btn primary onClick={descend}>Faire un pas de descente</Btn>
        <Readout>
          L = <b>{fr(vals.v.L, 4)}</b><br />
          ∂L/∂w = <b>{fr(vals.g.w, 4)}</b>, ∂L/∂b = <b>{fr(vals.g.b, 4)}</b><br />
          σ'(z) = <b>{fr(sig(vals.v.z) * (1 - sig(vals.v.z)), 4)}</b>{Math.abs(vals.v.z) > 4 ? ' (saturée)' : ''}
          {history.length > 0 && <><br />loss des pas précédents : {history.slice(-6).map((h) => fr(h, 3)).join(' → ')}</>}
        </Readout>
      </Controls>
    </div>
  );
}
