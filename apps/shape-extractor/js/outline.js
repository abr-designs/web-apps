// Created by Claude (claude-opus-5-5)
// Date: 2026-12-11
// Traces the edge of a coverage field and fits it with lines and cubic curves.

// Largest gap, in image pixels, allowed between the traced edge and the fitted path.
const CURVE_TOLERANCE = 0.45;
const LINE_TOLERANCE = 0.35;
const CORNER_TURN = (50 * Math.PI) / 180;

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const unit = (a) => mul(a, 1 / (Math.hypot(a[0], a[1]) || 1));

// Cell sides are 0 top, 1 right, 2 bottom, 3 left. Each entry lists [from, to] pairs that keep the shape on
// the left. The index adds 1 for a covered top-left corner, 2 top-right, 4 bottom-right, 8 bottom-left.
const CELL_LINES = [
  [], [[3, 0]], [[0, 1]], [[3, 1]], [[1, 2]], [[3, 0], [1, 2]], [[0, 2]], [[3, 2]],
  [[2, 3]], [[2, 0]], [[0, 1], [2, 3]], [[2, 1]], [[1, 3]], [[1, 0]], [[0, 3]], [],
];

/** Closed loops of points along the half-covered line (marching squares). @created Claude (claude-opus-5-5) 2026-12-11 */
function traceLoops(field, w, h) {
  const W = w + 2;
  const at = (x, y) => (x < 1 || y < 1 || x > w || y > h ? 0 : field[(y - 1) * w + x - 1]);
  const sideKey = (x, y, side) => 2 * ((side === 2 ? y + 1 : y) * W + (side === 1 ? x + 1 : x)) + (side % 2);
  const next = new Map();
  for (let y = 0; y <= h; y++) {
    for (let x = 0; x <= w; x++) {
      const cell = (at(x, y) >= 0.5) + (at(x + 1, y) >= 0.5) * 2 + (at(x + 1, y + 1) >= 0.5) * 4 + (at(x, y + 1) >= 0.5) * 8;
      for (const [from, to] of CELL_LINES[cell]) next.set(sideKey(x, y, from), sideKey(x, y, to));
    }
  }
  // Grid points are pixel centres, and the grid is padded by one, so grid (x, y) is image (x - 0.5, y - 0.5).
  const pointOn = (key) => {
    const x = (key >> 1) % W;
    const y = ((key >> 1) / W) | 0;
    const vertical = key & 1;
    const a = at(x, y);
    const t = (0.5 - a) / (at(x + 1 - vertical, y + vertical) - a);
    return [x - 0.5 + (vertical ? 0 : t), y - 0.5 + (vertical ? t : 0)];
  };
  const loops = [];
  while (next.size) {
    const loop = [];
    let key = next.keys().next().value;
    while (next.has(key)) {
      loop.push(pointOn(key));
      const to = next.get(key);
      next.delete(key);
      key = to;
    }
    loops.push(loop);
  }
  return loops;
}

/** @created Claude (claude-opus-5-5) 2026-12-11 */
const loopArea = (pts) => Math.abs(pts.reduce((sum, p, i) => sum + cross(p, pts[(i + 1) % pts.length]), 0)) / 2;

/** Points spaced about one pixel apart around a closed loop. @created Claude (claude-opus-5-5) 2026-12-11 */
function resample(pts) {
  const perimeter = pts.reduce((sum, p, i) => sum + dist(p, pts[(i + 1) % pts.length]), 0);
  const count = Math.max(8, Math.round(perimeter));
  const step = perimeter / count;
  const out = [];
  let walked = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const len = dist(a, b);
    while (out.length < count && out.length * step <= walked + len) {
      const t = len ? (out.length * step - walked) / len : 0;
      out.push(add(a, mul(sub(b, a), t)));
    }
    walked += len;
  }
  return out;
}

/**
 * Sharp corners as a map from point index to the true corner position. Pixels blunt a corner slightly, so
 * its position is where the two sides meet when extended. A rounded tip is blunted further and is skipped.
 * @created Claude (claude-opus-5-5) 2026-12-11
 */
function findCorners(pts) {
  const n = pts.length;
  const corners = new Map();
  if (n < 24) return corners;
  const p = (i) => pts[(i + n) % n];
  const side = (i, s) => {
    const near = add(p(i + 2 * s), p(i + 3 * s));
    const far = add(p(i + 4 * s), p(i + 5 * s));
    return { dir: unit(sub(far, near)), mid: mul(add(near, far), 0.25) };
  };
  const turns = pts.map((_, i) => Math.PI - Math.acos(Math.max(-1, Math.min(1, dot(side(i, -1).dir, side(i, 1).dir)))));
  for (let i = 0; i < n; i++) {
    if (turns[i] < CORNER_TURN) continue;
    let peak = true;
    for (let k = 1; k <= 4 && peak; k++) peak = turns[i] > turns[(i - k + n) % n] && turns[i] >= turns[(i + k) % n];
    if (!peak) continue;
    const a = side(i, -1);
    const b = side(i, 1);
    const tip = add(a.mid, mul(a.dir, cross(sub(b.mid, a.mid), b.dir) / cross(a.dir, b.dir)));
    // The turn stays flat for a few points around a corner, so the peak can land beside it.
    let at = i;
    for (let k = i - 4; k <= i + 4; k++) if (dist(tip, p(k)) < dist(tip, p(at))) at = (k + n) % n;
    if (dist(tip, p(at)) <= Math.min(4, 0.9 / Math.cos(turns[i] / 2))) corners.set(at, tip);
  }
  return corners;
}

/** Point at t on a cubic. @created Claude (claude-opus-5-5) 2026-12-11 */
function bezier(c, t) {
  const s = 1 - t;
  return add(add(mul(c[0], s * s * s), mul(c[1], 3 * s * s * t)), add(mul(c[2], 3 * s * t * t), mul(c[3], t * t * t)));
}

/** Least-squares cubic through points at the given parameters. @created Claude (claude-opus-5-5) 2026-12-11 */
function fitCubic(pts, u, tan1, tan2) {
  const first = pts[0];
  const last = pts[pts.length - 1];
  let c00 = 0;
  let c01 = 0;
  let c11 = 0;
  let x0 = 0;
  let x1 = 0;
  pts.forEach((point, i) => {
    const t = u[i];
    const s = 1 - t;
    const a1 = mul(tan1, 3 * s * s * t);
    const a2 = mul(tan2, 3 * s * t * t);
    const rest = sub(point, add(mul(first, s * s * s + 3 * s * s * t), mul(last, t * t * t + 3 * s * t * t)));
    c00 += dot(a1, a1);
    c01 += dot(a1, a2);
    c11 += dot(a2, a2);
    x0 += dot(a1, rest);
    x1 += dot(a2, rest);
  });
  const det = c00 * c11 - c01 * c01;
  const chord = dist(first, last);
  let l1 = det ? (x0 * c11 - x1 * c01) / det : 0;
  let l2 = det ? (c00 * x1 - c01 * x0) / det : 0;
  if (l1 < chord * 1e-3 || l2 < chord * 1e-3) l1 = l2 = chord / 3;
  return [first, add(first, mul(tan1, l1)), add(last, mul(tan2, l2)), last];
}

/** One Newton step moving t closer to the point on the curve nearest to p. @created Claude (claude-opus-5-5) 2026-12-11 */
function refine(c, p, t) {
  const s = 1 - t;
  const d = sub(bezier(c, t), p);
  const e = [0, 1, 2].map((i) => mul(sub(c[i + 1], c[i]), 3));
  const d1 = add(add(mul(e[0], s * s), mul(e[1], 2 * s * t)), mul(e[2], t * t));
  const d2 = add(mul(sub(e[1], e[0]), 2 * s), mul(sub(e[2], e[1]), 2 * t));
  const den = dot(d1, d1) + dot(d, d2);
  return den ? Math.max(0, Math.min(1, t - dot(d, d1) / den)) : t;
}

/** Fits an open run of points with as few cubics as the tolerance allows (Schneider). @created Claude (claude-opus-5-5) 2026-12-11 */
function fitRun(pts, tan1, tan2, out) {
  const n = pts.length;
  const first = pts[0];
  const last = pts[n - 1];
  const chord = dist(first, last);
  if (n < 3) {
    out.push([first, add(first, mul(tan1, chord / 3)), add(last, mul(tan2, chord / 3)), last]);
    return;
  }
  let u = [0];
  for (let i = 1; i < n; i++) u.push(u[i - 1] + dist(pts[i], pts[i - 1]));
  u = u.map((v) => v / u[n - 1]);
  let split = n >> 1;
  for (let round = 0; round < 6; round++) {
    const curve = fitCubic(pts, u, tan1, tan2);
    let worst = 0;
    for (let i = 1; i < n - 1; i++) {
      const gap = dist(bezier(curve, u[i]), pts[i]);
      if (gap > worst) {
        worst = gap;
        split = i;
      }
    }
    if (worst <= CURVE_TOLERANCE) {
      out.push(curve);
      return;
    }
    u = u.map((t, i) => refine(curve, pts[i], t));
  }
  // The tangent spans the same distance on both sides so a split near an end stays unbiased.
  const reach = Math.min(3, split, n - 1 - split);
  const tan = unit(sub(pts[split - reach], pts[split + reach]));
  fitRun(pts.slice(0, split + 1), tan1, tan, out);
  fitRun(pts.slice(split), mul(tan, -1), tan2, out);
}

/** @created Claude (claude-opus-5-5) 2026-12-11 */
function isStraight(pts) {
  const dir = unit(sub(pts[pts.length - 1], pts[0]));
  return pts.every((p) => Math.abs(cross(dir, sub(p, pts[0]))) <= LINE_TOLERANCE);
}

/** One closed loop as cubics, with null in place of handles for straight sides. @created Claude (claude-opus-5-5) 2026-12-11 */
function fitLoop(raw) {
  const pts = resample(raw);
  const n = pts.length;
  const corners = findCorners(pts);
  const marks = [...corners.keys()].sort((a, b) => a - b);
  const curves = [];
  if (!marks.length) {
    const tan = unit(sub(pts[3], pts[n - 3]));
    fitRun([...pts, pts[0]], tan, mul(tan, -1), curves);
    return curves;
  }
  marks.forEach((from, k) => {
    const to = k + 1 < marks.length ? marks[k + 1] : marks[0] + n;
    const run = [corners.get(from)];
    // The points beside a corner are blunted by pixels, so the run skips them.
    for (let i = from + 2; i <= to - 2; i++) run.push(pts[i % n]);
    run.push(corners.get(to % n));
    const last = run.length - 1;
    if (isStraight(run)) {
      curves.push([run[0], null, null, run[last]]);
      return;
    }
    const reach = Math.min(3, last);
    fitRun(run, unit(sub(run[reach], run[0])), unit(sub(run[last - reach], run[last])), curves);
  });
  return curves;
}

/** SVG path data for every outline in a field, growing bounds to contain them. @created Claude (claude-opus-5-5) 2026-12-11 */
export function outlineToPath(field, w, h, bounds) {
  const fmt = (p) => `${Math.round(p[0] * 100) / 100} ${Math.round(p[1] * 100) / 100}`;
  const grow = ([x, y]) => {
    bounds.left = Math.min(bounds.left, x);
    bounds.right = Math.max(bounds.right, x);
    bounds.top = Math.min(bounds.top, y);
    bounds.bottom = Math.max(bounds.bottom, y);
  };
  let d = '';
  for (const loop of traceLoops(field, w, h)) {
    // Loops this small are image noise.
    if (loopArea(loop) < 6) continue;
    const curves = fitLoop(loop);
    d += `M${fmt(curves[0][0])}`;
    for (const c of curves) {
      grow(c[0]);
      if (!c[1]) {
        d += `L${fmt(c[3])}`;
        continue;
      }
      d += `C${fmt(c[1])} ${fmt(c[2])} ${fmt(c[3])}`;
      for (let t = 1; t < 16; t++) grow(bezier(c, t / 16));
    }
    d += 'Z';
  }
  return d;
}
