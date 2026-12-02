// The circuit: a closed Catmull-Rom spline through the control points, sampled into a dense
// centreline. The centreline is the source of truth for progress (laps), off-track checks, the
// AI racing line and the minimap.
import { FIELD, TRACK_HALF, TRACK_POINTS } from './config.js';

/** Samples along the centreline; the loop is closed, so index wraps. */
const SAMPLES = 720;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildCentreline() {
  const points = [];
  const n = TRACK_POINTS.length;
  for (let i = 0; i < n; i += 1) {
    const p0 = TRACK_POINTS[(i - 1 + n) % n];
    const p1 = TRACK_POINTS[i];
    const p2 = TRACK_POINTS[(i + 1) % n];
    const p3 = TRACK_POINTS[(i + 2) % n];
    const steps = Math.floor(SAMPLES / n);
    for (let s = 0; s < steps; s += 1) points.push(catmullRom(p0, p1, p2, p3, s / steps));
  }
  // Cumulative distance and heading per sample.
  const dist = new Float64Array(points.length + 1);
  for (let i = 0; i < points.length; i += 1) {
    const next = points[(i + 1) % points.length];
    dist[i + 1] = dist[i] + Math.hypot(next[0] - points[i][0], next[1] - points[i][1]);
  }
  return { points, dist, length: dist[points.length], count: points.length };
}

const line = buildCentreline();

/** Heading of the centreline at sample `i`, in radians. */
export function headingAt(i) {
  const a = line.points[((i % line.count) + line.count) % line.count];
  const b = line.points[((i + 1) % line.count + line.count) % line.count];
  return Math.atan2(b[1] - a[1], b[0] - a[0]);
}

/** Curvature at sample `i`: how sharply the track turns, rad per sample. Positive is a left turn. */
export function curvatureAt(i) {
  const a = headingAt(i - 2);
  const b = headingAt(i + 2);
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d / 4;
}

/** Distance along the centreline at sample `i`. */
export function distanceAt(i) {
  return line.dist[((i % line.count) + line.count) % line.count];
}

export const TRACK_LENGTH = line.length;
export const TRACK_COUNT = line.count;

/** Point on the centreline at sample `i` (wraps). */
export function pointAt(i) {
  return line.points[((i % line.count) + line.count) % line.count];
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + dx * t;
  const cy = ay + dy * t;
  return { dist: Math.hypot(px - cx, py - cy), x: cx, y: cy };
}

/**
 * The nearest centreline sample to (x, y), searching a window around `hint` (the caller's last
 * known index). Returns { index, dist, x, y } — the sample index, the distance to the track, and
 * the closest point on it.
 */
export function nearestOnTrack(x, y, hint) {
  const count = line.count;
  let best = { index: hint, dist: Infinity, x: 0, y: 0 };
  // A car moves at most ~3 samples a step, so a ±20 window always contains it, and a narrow
  // window keeps the search from snapping across to a parallel stretch of track.
  const window = 20;
  for (let k = -window; k <= window; k += 1) {
    const i = ((hint + k) % count + count) % count;
    const a = line.points[i];
    const b = line.points[(i + 1) % count];
    const d = distToSegment(x, y, a[0], a[1], b[0], b[1]);
    if (d.dist < best.dist) best = { index: i, dist: d.dist, x: d.x, y: d.y };
  }
  // A car that teleports (or a stale hint) falls back to a full scan.
  if (best.dist > TRACK_HALF + 120) {
    for (let i = 0; i < count; i += 1) {
      const a = line.points[i];
      const b = line.points[(i + 1) % count];
      const d = distToSegment(x, y, a[0], a[1], b[0], b[1]);
      if (d.dist < best.dist) best = { index: i, dist: d.dist, x: d.x, y: d.y };
    }
  }
  return best;
}

/** The whole centreline, for drawing the track and the minimap. */
export function centrelinePoints() {
  return line.points;
}

export { FIELD };
