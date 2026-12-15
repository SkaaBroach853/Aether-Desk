export interface Vector {
  x: number;
  y: number;
}
export interface Rect extends Vector {
  width: number;
  height: number;
}
export const clamp = (v: number, min: number, max: number) =>
  Math.max(min, Math.min(max, Number.isFinite(v) ? v : min));
export const snapToGrid = (v: number, grid = 12) => (grid > 0 ? Math.round(v / grid) * grid : v);
export function clampPosition(
  p: Vector,
  size: { width: number; height: number },
  area: Rect,
): Vector {
  return {
    x: clamp(p.x, area.x, area.x + Math.max(0, area.width - size.width)),
    y: clamp(p.y, area.y, area.y + Math.max(0, area.height - size.height)),
  };
}
export function magneticSnap(
  p: Vector,
  size: { width: number; height: number },
  area: Rect,
  threshold = 14,
): Vector {
  const c = clampPosition(p, size, area);
  for (const axis of ['x', 'y'] as const) {
    const end =
      area[axis] +
      Math.max(
        0,
        area[axis === 'x' ? 'width' : 'height'] - size[axis === 'x' ? 'width' : 'height'],
      );
    if (Math.abs(c[axis] - area[axis]) < threshold) c[axis] = area[axis];
    else if (Math.abs(c[axis] - end) < threshold) c[axis] = end;
  }
  return c;
}
export function springStep(
  state: { position: Vector; velocity: Vector },
  target: Vector,
  delta: number,
  options: { stiffness?: number; damping?: number; mass?: number } = {},
) {
  const position = { ...state.position },
    velocity = { ...state.velocity },
    duration = clamp(delta, 0, 0.1),
    steps = Math.max(1, Math.ceil(duration * 240)),
    dt = duration / steps;
  for (let i = 0; i < steps; i++)
    for (const axis of ['x', 'y'] as const) {
      velocity[axis] +=
        (((target[axis] - position[axis]) * (options.stiffness ?? 210) -
          velocity[axis] * (options.damping ?? 28)) /
          (options.mass ?? 1)) *
        dt;
      position[axis] += velocity[axis] * dt;
      if (Math.abs(target[axis] - position[axis]) < 0.02 && Math.abs(velocity[axis]) < 0.05) {
        position[axis] = target[axis];
        velocity[axis] = 0;
      }
    }
  return { position, velocity };
}
export function projectThrow(p: Vector, v: Vector, friction = 7, max = 220) {
  const dx = v.x / Math.max(0.1, friction),
    dy = v.y / Math.max(0.1, friction),
    scale = Math.min(1, max / Math.max(1, Math.hypot(dx, dy)));
  return { x: p.x + dx * scale, y: p.y + dy * scale };
}
