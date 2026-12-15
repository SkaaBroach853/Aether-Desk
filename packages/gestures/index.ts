export interface GesturePoint {
  x: number;
  y: number;
  pressure?: number;
}
export type GestureName = 'tick' | 'cross' | 'horizontal' | 'zigzag' | 'circle';
export interface GestureResult {
  name: GestureName;
  confidence: number;
  bounds: { x: number; y: number; width: number; height: number };
}
const distance = (a: GesturePoint, b: GesturePoint) => Math.hypot(a.x - b.x, a.y - b.y);
const length = (p: GesturePoint[]) => p.reduce((n, v, i) => n + (i ? distance(p[i - 1], v) : 0), 0);
export function recognizeGesture(
  input: readonly (readonly GesturePoint[])[],
  options: { enabled?: boolean; minConfidence?: number } = {},
): GestureResult | null {
  if (options.enabled !== true || !input.length || input.length > 2) return null;
  const strokes = input.map((p) => p.filter((v) => Number.isFinite(v.x) && Number.isFinite(v.y)));
  const points = strokes.flat();
  if (points.length < 3) return null;
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y),
    x = Math.min(...xs),
    y = Math.min(...ys),
    width = Math.max(...xs) - x,
    height = Math.max(...ys) - y;
  const bounds = { x, y, width, height },
    diag = Math.hypot(width, height);
  if (diag < 28) return null;
  let name: GestureName | undefined,
    confidence = 0;
  if (strokes.length === 2) {
    const [a, b] = strokes;
    if (a.length < 2 || b.length < 2) return null;
    const A = a[0],
      B = a.at(-1)!,
      C = b[0],
      D = b.at(-1)!,
      rx = B.x - A.x,
      ry = B.y - A.y,
      sx = D.x - C.x,
      sy = D.y - C.y,
      den = rx * sy - ry * sx;
    const t = ((C.x - A.x) * sy - (C.y - A.y) * sx) / den,
      u = ((C.x - A.x) * ry - (C.y - A.y) * rx) / den;
    const dot = Math.abs((rx * sx + ry * sy) / (distance(A, B) * distance(C, D)));
    if (
      t > 0.18 &&
      t < 0.82 &&
      u > 0.18 &&
      u < 0.82 &&
      dot < 0.6 &&
      length(a) / distance(A, B) < 1.15 &&
      length(b) / distance(C, D) < 1.15 &&
      Math.abs(ry) > 10 &&
      Math.abs(sy) > 10
    ) {
      name = 'cross';
      confidence = 0.97 - dot * 0.06;
    }
  } else {
    const p = strokes[0],
      start = p[0],
      end = p.at(-1)!,
      path = length(p),
      chord = distance(start, end),
      ratio = width / Math.max(1, height);
    if (width >= 42 && height <= Math.max(6, width * 0.1) && path / Math.max(chord, 1) < 1.12) {
      name = 'horizontal';
      confidence = 0.97 - (height / width) * 0.3;
    }
    const bi = p.reduce((best, v, i) => (v.y > p[best].y ? i : best), 0),
      bottom = p[bi],
      l1 = distance(start, bottom),
      l2 = distance(bottom, end);
    if (
      bi > 0 &&
      bi < p.length - 1 &&
      start.x < bottom.x &&
      bottom.x < end.x &&
      bottom.y - start.y > 10 &&
      bottom.y - end.y > 20 &&
      l2 > l1 * 1.12 &&
      path / (l1 + l2) < 1.12 &&
      width > 28 &&
      height > 24
    ) {
      name = 'tick';
      confidence = 0.94;
    }
    if (
      width >= 28 &&
      height >= 28 &&
      ratio > 0.55 &&
      ratio < 1.8 &&
      chord / diag < 0.23 &&
      p.length >= 10
    ) {
      const radii = p.map((v) =>
          Math.hypot((v.x - x - width / 2) / (width / 2), (v.y - y - height / 2) / (height / 2)),
        ),
        mean = radii.reduce((a, b) => a + b, 0) / radii.length,
        dev = Math.sqrt(radii.reduce((a, b) => a + (b - mean) ** 2, 0) / radii.length),
        perim = Math.PI * Math.sqrt((width ** 2 + height ** 2) / 2);
      if (dev < 0.16 && path / perim > 0.78 && path / perim < 1.3) {
        name = 'circle';
        confidence = Math.min(0.98, 0.99 - dev * 0.7 - (chord / diag) * 0.2);
      }
    }
    let changes = 0,
      last = 0;
    for (let i = 1; i < p.length; i++) {
      const d = p[i].y - p[i - 1].y,
        sign = Math.abs(d) > height * 0.15 ? Math.sign(d) : 0;
      if (sign && last && sign !== last) changes++;
      if (sign) last = sign;
    }
    if (
      width > 45 &&
      height > 14 &&
      ratio > 1.25 &&
      changes >= 3 &&
      changes <= 9 &&
      path / Math.max(chord, 1) > 1.4
    ) {
      name = 'zigzag';
      confidence = 0.92;
    }
  }
  return name && confidence >= (options.minConfidence ?? 0.87)
    ? { name, confidence, bounds }
    : null;
}
export function createTripleClickDetector(interval = 650, tolerance = 18) {
  let clicks: { time: number; x: number; y: number }[] = [];
  return {
    click(time: number, x = 0, y = 0) {
      if (![time, x, y].every(Number.isFinite)) {
        clicks = [];
        return false;
      }
      const previous = clicks.at(-1);
      if (
        previous &&
        (time < previous.time ||
          time - clicks[0].time > interval ||
          distance({ x, y }, clicks[0]) > tolerance)
      )
        clicks = [];
      clicks.push({ time, x, y });
      if (clicks.length === 3) {
        clicks = [];
        return true;
      }
      return false;
    },
    reset() {
      clicks = [];
    },
  };
}
