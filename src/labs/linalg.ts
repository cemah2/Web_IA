// Small dense linear algebra for 3 × 3 matrices (row-major number[][]), used by the algebra labs.
export type M3 = number[][];
export type V3 = [number, number, number];

export const I3 = (): M3 => [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
export const mul = (A: M3, B: M3): M3 => A.map((r) => [0, 1, 2].map((j) => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
export const mv = (A: M3, v: number[]): V3 => [0, 1, 2].map((i) => A[i][0] * v[0] + A[i][1] * v[1] + A[i][2] * v[2]) as V3;
export const T = (A: M3): M3 => [0, 1, 2].map((i) => [0, 1, 2].map((j) => A[j][i]));
export const lerpM = (A: M3, B: M3, t: number): M3 => A.map((r, i) => r.map((x, j) => (1 - t) * x + t * B[i][j]));
export const det = (A: M3) =>
  A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);
export const trace = (A: M3) => A[0][0] + A[1][1] + A[2][2];
export const norm = (v: number[]) => Math.hypot(...v);
export const cross = (a: number[], b: number[]): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);

/** Roots of x³ + a x² + b x + c (real and complex pairs). */
export function cubicRoots(a: number, b: number, c: number): { re: number; im: number }[] {
  const p = b - (a * a) / 3;
  const q = (2 * a * a * a) / 27 - (a * b) / 3 + c;
  const disc = (q * q) / 4 + (p * p * p) / 27;
  const shift = -a / 3;
  if (Math.abs(disc) < 1e-12) {
    const u = Math.cbrt(-q / 2);
    return [{ re: 2 * u + shift, im: 0 }, { re: -u + shift, im: 0 }, { re: -u + shift, im: 0 }];
  }
  if (disc > 0) {
    const s = Math.sqrt(disc);
    const u = Math.cbrt(-q / 2 + s);
    const v = Math.cbrt(-q / 2 - s);
    const re = -(u + v) / 2 + shift;
    const im = (Math.sqrt(3) / 2) * (u - v);
    return [{ re: u + v + shift, im: 0 }, { re, im }, { re, im: -im }];
  }
  const r = Math.sqrt((-p * p * p) / 27);
  const phi = Math.acos(Math.max(-1, Math.min(1, -q / (2 * r))));
  const m = 2 * Math.cbrt(r);
  return [0, 1, 2].map((k) => ({ re: m * Math.cos((phi + 2 * Math.PI * k) / 3) + shift, im: 0 }));
}

export function eigenvalues(A: M3) {
  const tr = trace(A);
  const c2 = A[0][0] * A[1][1] - A[0][1] * A[1][0] + A[0][0] * A[2][2] - A[0][2] * A[2][0] + A[1][1] * A[2][2] - A[1][2] * A[2][1];
  // det(λI − A) = λ³ − tr λ² + c2 λ − det
  return cubicRoots(-tr, c2, -det(A)).sort((x, y) => Math.abs(y.re) - Math.abs(x.re));
}

/** A unit vector of the null space of (A − λ I), for a real eigenvalue λ. */
export function eigenvector(A: M3, lam: number): V3 | null {
  const B = A.map((r, i) => r.map((x, j) => x - (i === j ? lam : 0)));
  let best: V3 | null = null;
  let bn = 0;
  for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) {
    const v = cross(B[i], B[j]);
    const n = norm(v);
    if (n > bn) { bn = n; best = v; }
  }
  if (!best || bn < 1e-9) {
    // rank ≤ 1: any vector orthogonal to the non-zero row
    const row = B.find((r) => norm(r) > 1e-9);
    if (!row) return [1, 0, 0];
    const v = cross(row, Math.abs(row[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
    return v.map((x) => x / norm(v)) as V3;
  }
  return best.map((x) => x / bn) as V3;
}

/** Rank by Gaussian elimination with a tolerance. */
export function rank(A: number[][], tol = 1e-8) {
  const M = A.map((r) => [...r]);
  let r = 0;
  const rows = M.length, cols = M[0].length;
  for (let c = 0; c < cols && r < rows; c++) {
    let p = r;
    for (let i = r + 1; i < rows; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    if (Math.abs(M[p][c]) < tol) continue;
    [M[r], M[p]] = [M[p], M[r]];
    for (let i = r + 1; i < rows; i++) {
      const f = M[i][c] / M[r][c];
      for (let j = c; j < cols; j++) M[i][j] -= f * M[r][j];
    }
    r++;
  }
  return r;
}

/** Rotation matrix from Euler angles (radians), Z·Y·X. */
export function rotation(ax: number, ay: number, az: number): M3 {
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(ax), Math.sin(ax), Math.cos(ay), Math.sin(ay), Math.cos(az), Math.sin(az)];
  const Rx = [[1, 0, 0], [0, cx, -sx], [0, sx, cx]];
  const Ry = [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]];
  const Rz = [[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]];
  return mul(Rz, mul(Ry, Rx));
}

/** Rotation about a unit axis by angle θ (Rodrigues), useful to interpolate rotations. */
export function axisAngle(R: M3): { axis: V3; angle: number } {
  const c = Math.max(-1, Math.min(1, (trace(R) - 1) / 2));
  const angle = Math.acos(c);
  if (angle < 1e-6) return { axis: [0, 0, 1], angle: 0 };
  let axis: V3 = [R[2][1] - R[1][2], R[0][2] - R[2][0], R[1][0] - R[0][1]];
  const n = norm(axis);
  if (n < 1e-6) {
    // angle ≈ π
    const v = eigenvector(R, 1) ?? [1, 0, 0];
    return { axis: v, angle };
  }
  axis = axis.map((x) => x / n) as V3;
  return { axis, angle };
}

export function rodrigues(axis: V3, angle: number): M3 {
  const [x, y, z] = axis;
  const c = Math.cos(angle), s = Math.sin(angle), C = 1 - c;
  return [
    [c + x * x * C, x * y * C - z * s, x * z * C + y * s],
    [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
    [z * x * C - y * s, z * y * C + x * s, c + z * z * C],
  ];
}

/** Jacobi eigen-decomposition of a symmetric 3 × 3 matrix: values (descending) and vectors (columns). */
export function symEig(S: M3): { values: number[]; vectors: M3 } {
  const A = S.map((r) => [...r]);
  const V = I3();
  for (let sweep = 0; sweep < 50; sweep++) {
    let off = 0;
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 3; q++) off += A[p][q] * A[p][q];
    if (off < 1e-20) break;
    for (let p = 0; p < 3; p++) for (let q = p + 1; q < 3; q++) {
      if (Math.abs(A[p][q]) < 1e-15) continue;
      const theta = (A[q][q] - A[p][p]) / (2 * A[p][q]);
      const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) {
        const akp = A[k][p], akq = A[k][q];
        A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq;
      }
      for (let k = 0; k < 3; k++) {
        const apk = A[p][k], aqk = A[q][k];
        A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk;
      }
      for (let k = 0; k < 3; k++) {
        const vkp = V[k][p], vkq = V[k][q];
        V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq;
      }
    }
  }
  const idx = [0, 1, 2].sort((i, j) => A[j][j] - A[i][i]);
  return { values: idx.map((i) => A[i][i]), vectors: [0, 1, 2].map((r) => idx.map((i) => V[r][i])) };
}

/** SVD of a 3 × 3 matrix through the eigen-decomposition of AᵀA, with U and V proper rotations when possible. */
export function svd3(A: M3): { U: M3; S: number[]; V: M3 } {
  const { values, vectors: V } = symEig(mul(T(A), A));
  const S = values.map((x) => Math.sqrt(Math.max(0, x)));
  const U: M3 = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  const cols: V3[] = [];
  for (let i = 0; i < 3; i++) {
    const v = [V[0][i], V[1][i], V[2][i]];
    let u = mv(A, v) as number[];
    if (S[i] > 1e-9) u = u.map((x) => x / S[i]);
    else u = i === 2 && cols.length === 2 ? cross(cols[0], cols[1]) : [0, 0, 0];
    cols.push(u as V3);
  }
  if (norm(cols[1]) < 1e-9) {
    const a = cols[0];
    const b = cross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]);
    cols[1] = b.map((x) => x / norm(b)) as V3;
  }
  if (norm(cols[2]) < 1e-9) cols[2] = cross(cols[0], cols[1]);
  for (let i = 0; i < 3; i++) for (let r = 0; r < 3; r++) U[r][i] = cols[i][r];
  return { U, S, V };
}
