import { Canvas, useThree } from '@react-three/fiber';
import { Html as DreiHtml, Line, OrbitControls } from '@react-three/drei';
import type { ComponentProps } from 'react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import type { Palette } from './ui';

let webglCache: boolean | null = null;
export function hasWebGL() {
  if (webglCache !== null) return webglCache;
  try { const c = document.createElement('canvas'); webglCache = !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { webglCache = false; }
  return webglCache;
}

export function NoWebGL({ transparent = false }: { transparent?: boolean }) {
  if (transparent) return null;
  return (
    <div className="lab-loading" style={{ position: 'absolute', inset: 0, minHeight: 0, padding: '1rem' }}>
      <div style={{ maxWidth: '42ch', textAlign: 'center' }}>
        <p><b>La vue 3D a besoin de WebGL.</b></p>
        <p className="small">Ton navigateur ne le fournit pas (accélération matérielle désactivée ?). Les réglages et les valeurs à côté fonctionnent quand même.</p>
      </div>
    </div>
  );
}

export function Scene({ children, camera = [4.2, 3.4, 4.6], target = [0, 0, 0], fov = 42, pal, controls = true, onPointerMissed, frameloop = 'always', autoRotate = false, zUp = true, transparent = false, zoom = true, label = 'Scène 3D interactive : glisser pour tourner, molette pour zoomer.' }: {
  label?: string; children: ReactNode; camera?: [number, number, number]; target?: [number, number, number]; fov?: number; pal: Palette;
  controls?: boolean; onPointerMissed?: () => void; frameloop?: 'always' | 'demand'; autoRotate?: boolean; zUp?: boolean; transparent?: boolean; zoom?: boolean;
}) {
  const [ok] = useState(hasWebGL);
  if (!ok) return <NoWebGL transparent={transparent} />;
  return (
    <Canvas
      dpr={[1, 2]}
      frameloop={frameloop}
      camera={{ position: camera, fov, near: 0.05, far: 200, up: zUp ? [0, 0, 1] : [0, 1, 0] }}
      gl={{ antialias: true, preserveDrawingBuffer: false, alpha: transparent }}
      onPointerMissed={onPointerMissed}
      role="img"
      aria-label={label}
      style={{ position: 'absolute', inset: 0 }}
    >
      {!transparent && <color attach="background" args={[pal.stage]} />}
      <ambientLight intensity={pal.dark ? 0.55 : 0.75} />
      <directionalLight position={[5, -4, 8]} intensity={pal.dark ? 1.4 : 1.6} />
      <directionalLight position={[-6, 5, 3]} intensity={0.45} />
      {children}
      {controls && <OrbitControls makeDefault target={target} enableDamping dampingFactor={0.12} autoRotate={autoRotate} autoRotateSpeed={0.6} enableZoom={zoom} />}
    </Canvas>
  );
}

export function Arrow({ to, from = [0, 0, 0], color, width = 3, head = 0.12, label, dashed = false, opacity = 1 }: {
  to: [number, number, number]; from?: [number, number, number]; color: string; width?: number; head?: number; label?: ReactNode; dashed?: boolean; opacity?: number;
}) {
  const { pos, quat, len } = useMemo(() => {
    const a = new THREE.Vector3(...from);
    const b = new THREE.Vector3(...to);
    const d = b.clone().sub(a);
    const len = d.length();
    const q = new THREE.Quaternion();
    if (len > 1e-9) q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    const pos = b.clone().sub(d.clone().normalize().multiplyScalar(Math.min(head, len) / 2));
    return { pos, quat: q, len };
  }, [from[0], from[1], from[2], to[0], to[1], to[2], head]);
  if (len < 1e-6) return null;
  const shaftEnd = new THREE.Vector3(...to).sub(new THREE.Vector3(...to).sub(new THREE.Vector3(...from)).normalize().multiplyScalar(Math.min(head, len) * 0.9));
  return (
    <group>
      <Line points={[from, shaftEnd.toArray() as [number, number, number]]} color={color} lineWidth={width} dashed={dashed} dashSize={0.08} gapSize={0.06} transparent opacity={opacity} />
      <mesh position={pos} quaternion={quat}>
        <coneGeometry args={[head * 0.42, Math.min(head, len), 16]} />
        <meshBasicMaterial color={color} transparent opacity={opacity} />
      </mesh>
      {label !== undefined && label !== null && (
        <Html position={to} center style={{ transform: 'translate(14px,-12px)' }} zIndexRange={[10, 0]}>
          <span className="lab-label">{label}</span>
        </Html>
      )}
    </group>
  );
}

export function Axes({ size = 2.5, pal, labels = ['x', 'y', 'z'] }: { size?: number; pal: Palette; labels?: string[] }) {
  const c = pal.ink3;
  return (
    <group>
      {[[size, 0, 0], [0, size, 0], [0, 0, size]].map((p, i) => (
        <group key={i}>
          <Line points={[[-p[0] * 0.4, -p[1] * 0.4, -p[2] * 0.4], p as [number, number, number]]} color={c} lineWidth={1} transparent opacity={0.7} />
          <Html position={p as [number, number, number]} center zIndexRange={[5, 0]}><span className="lab-label" style={{ color: pal.ink3, background: 'transparent' }}>{labels[i]}</span></Html>
        </group>
      ))}
    </group>
  );
}

/** A flat grid on the z = 0 plane. */
export function FloorGrid({ size = 6, step = 0.5, pal, z = 0 }: { size?: number; step?: number; pal: Palette; z?: number }) {
  const pts = useMemo(() => {
    const out: number[] = [];
    for (let v = -size; v <= size + 1e-9; v += step) {
      out.push(v, -size, z, v, size, z, -size, v, z, size, v, z);
    }
    return new Float32Array(out);
  }, [size, step, z]);
  return (
    <lineSegments>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[pts, 3]} /></bufferGeometry>
      <lineBasicMaterial color={pal.rule2} transparent opacity={pal.dark ? 0.35 : 0.6} />
    </lineSegments>
  );
}

/** Colormap from blue (low) through paper to orange (high), matched to the charter. */
export function heat(t: number, pal: Palette): THREE.Color {
  const lo = new THREE.Color(pal.blue);
  const mid = new THREE.Color(pal.dark ? '#26305a' : '#eef2f8');
  const hi = new THREE.Color(pal.orange);
  t = Math.max(0, Math.min(1, t));
  return t < 0.5 ? lo.clone().lerp(mid, t * 2) : mid.clone().lerp(hi, (t - 0.5) * 2);
}

/** Sequential colormap (deep blue to yellow) for surfaces. */
export function seq(t: number): THREE.Color {
  const stops = ['#1d2a6b', '#2a78d6', '#1baf7a', '#c9c94a', '#eda100'];
  t = Math.max(0, Math.min(0.9999, t)) * (stops.length - 1);
  const i = Math.floor(t);
  return new THREE.Color(stops[i]).lerp(new THREE.Color(stops[i + 1]), t - i);
}

/**
 * drei's Html, mounted one frame late. On the first commit of a Canvas, the canvas is not yet inside its container,
 * so the first Html of a scene found no parent and never showed (the x-axis label of every 3D lab was missing).
 */
export function Html(props: ComponentProps<typeof DreiHtml>) {
  const [ready, setReady] = useState(false);
  useEffect(() => { const id = requestAnimationFrame(() => setReady(true)); return () => cancelAnimationFrame(id); }, []);
  return ready ? <DreiHtml {...props} /> : null;
}

/** Move the camera and the orbit target when they change (the Canvas camera prop is only read once). */
export function FrameCamera({ position, target }: { position: [number, number, number]; target: [number, number, number] }) {
  const camera = useThree((st) => st.camera);
  const controls = useThree((st) => st.controls) as any;
  useEffect(() => {
    camera.position.set(...position);
    if (controls?.target) { controls.target.set(...target); controls.update(); } else camera.lookAt(...target);
  }, [camera, controls, ...position, ...target]);
  return null;
}
