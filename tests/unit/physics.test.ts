import { describe, expect, it } from 'vitest';
import { clampPosition, projectThrow, springStep, magneticSnap } from '../../packages/physics';
import { paperFallState } from '../../packages/physics/paper';
describe('desktop physics', () => {
  it('releases paper continuously and limits downward speed through drag', () => {
    const options = {
      width: 360,
      height: 440,
      x: 250,
      y: 200,
      viewportWidth: 1920,
      viewportHeight: 1080,
    };
    expect(paperFallState(0, options)).toMatchObject({ x: 250, y: 200, bend: 0, roll: 0 });
    const early = paperFallState(0.2, options),
      late = paperFallState(2, options),
      next = paperFallState(2.1, options);
    expect(early.y).toBeGreaterThan(200);
    expect(late.bend).toBeGreaterThan(10);
    expect((next.y - late.y) / 0.1).toBeLessThan(500);
    expect(paperFallState(late.duration, options)).toMatchObject({ done: true, opacity: 0 });
    for (let t = 0; t < 8; t += 0.07)
      expect(
        Object.values(paperFallState(t, options)).every(
          (v) => typeof v === 'boolean' || Number.isFinite(v),
        ),
      ).toBe(true);
  });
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
