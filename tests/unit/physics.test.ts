import { describe, expect, it } from 'vitest';
import { clampPosition, projectThrow, springStep, magneticSnap } from '../../packages/physics';
describe('desktop physics', () => {
  it('keeps notes visible on negative-coordinate monitors', () => {
    expect(
      clampPosition(
        { x: 400, y: -200 },
        { width: 300, height: 200 },
        { x: -1920, y: -100, width: 1920, height: 1080 },
      ),
    ).toEqual({ x: -300, y: -100 });
  });
  it('recovers oversized notes to the visible origin', () => {
    expect(
      clampPosition(
        { x: 100, y: 100 },
        { width: 2200, height: 1400 },
        { x: 0, y: 0, width: 1920, height: 1080 },
      ),
    ).toEqual({ x: 0, y: 0 });
  });
  it('converges a spring after a stalled frame without instability', () => {
    let s = { position: { x: 0, y: 0 }, velocity: { x: 0, y: 0 } };
    const target = { x: 300, y: -100 };
    s = springStep(s, target, 5);
    expect(s.position.x).toBeGreaterThan(0);
    expect(s.position.x).toBeLessThan(300);
    for (let i = 0; i < 240; i++) s = springStep(s, target, 1 / 60);
    expect(s.position).toEqual(target);
  });
  it('caps momentum and snaps a nearby edge', () => {
    expect(
      Math.hypot(...Object.values(projectThrow({ x: 0, y: 0 }, { x: 10000, y: 10000 }))),
    ).toBeCloseTo(220);
    expect(
      magneticSnap(
        { x: 6, y: 44 },
        { width: 300, height: 200 },
        { x: 0, y: 0, width: 1920, height: 1080 },
      ).x,
    ).toBe(0);
  });
});
