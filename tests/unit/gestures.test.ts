import { describe, expect, it } from 'vitest';
import { createTripleClickDetector, recognizeGesture } from '../../packages/gestures';
const line = (x: number, y: number, X: number, Y: number) =>
  Array.from({ length: 20 }, (_, i) => ({ x: x + ((X - x) * i) / 19, y: y + ((Y - y) * i) / 19 }));
describe('intentional gestures', () => {
  it('recognizes an X independent of stroke direction', () => {
    expect(
      recognizeGesture([line(0, 0, 70, 70), line(70, 0, 0, 70)], { enabled: true })?.name,
    ).toBe('cross');
  });
  it('recognizes a tick', () => {
    expect(
      recognizeGesture([[...line(0, 30, 20, 55), ...line(20, 55, 75, 0)]], { enabled: true })?.name,
    ).toBe('tick');
  });
  it('recognizes a circle and rejects an open arc', () => {
    const circle = Array.from({ length: 65 }, (_, i) => ({
      x: 60 + Math.cos((i / 64) * Math.PI * 2) * 40,
      y: 60 + Math.sin((i / 64) * Math.PI * 2) * 40,
    }));
    expect(recognizeGesture([circle], { enabled: true })?.name).toBe('circle');
    expect(recognizeGesture([circle.slice(0, 40)], { enabled: true })).toBeNull();
  });
  it('rejects all commands unless gesture mode explicitly enabled', () => {
    expect(recognizeGesture([line(0, 0, 100, 0)])).toBeNull();
    expect(recognizeGesture([line(0, 0, 100, 0)], { enabled: false })).toBeNull();
  });
  it('rejects tiny marks and invalid input', () => {
    expect(recognizeGesture([line(0, 0, 4, 2)], { enabled: true })).toBeNull();
    expect(
      recognizeGesture(
        [
          [
            { x: NaN, y: 1 },
            { x: 1, y: Infinity },
          ],
        ],
        { enabled: true },
      ),
    ).toBeNull();
  });
});
describe('triple click safety', () => {
  it('requires three nearby clicks in a whole configurable interval', () => {
    const d = createTripleClickDetector(600);
    expect(d.click(0, 10, 10)).toBe(false);
    expect(d.click(250, 11, 10)).toBe(false);
    expect(d.click(599, 10, 11)).toBe(true);
    expect(d.click(650, 10, 10)).toBe(false);
  });
  it('resets on drag expiry and spatial movement', () => {
    const d = createTripleClickDetector(600, 10);
    d.click(0);
    d.click(100);
    expect(d.click(200, 30, 0)).toBe(false);
    d.reset();
    d.click(300);
    d.click(700);
    expect(d.click(1000)).toBe(false);
    d.reset();
    expect(d.click(1010)).toBe(false);
  });
});
