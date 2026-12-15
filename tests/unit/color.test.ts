import { describe, it, expect } from 'vitest';
import { readableInk } from '../../packages/ui/color';
describe('readable paper foregrounds', () => {
  it('keeps dark ink on light paper', () => expect(readableInk('#ffffff')).toBe('#344132'));
  it('uses white on dark paper', () => expect(readableInk('#000000')).toBe('#ffffff'));
  it('uses high-contrast black on middle gray', () =>
    expect(readableInk('#888888')).toBe('#000000'));
  it('respects material backgrounds independently of the selected tint', () => {
    expect(readableInk('#f5e7a3', 'chalkboard')).toBe('#ffffff');
    expect(readableInk('#000000', 'whiteboard')).toBe('#344132');
  });
});
