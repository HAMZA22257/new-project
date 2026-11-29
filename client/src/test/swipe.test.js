import { describe, expect, it } from 'vitest';
import { swipeStep } from '../lib/swipe.js';

describe('swipeStep', () => {
  it('follows the reading direction', () => {
    expect(swipeStep(90, 5, true)).toBe(1);
    expect(swipeStep(-90, 5, true)).toBe(-1);
    expect(swipeStep(-90, 5, false)).toBe(1);
    expect(swipeStep(90, 5, false)).toBe(-1);
  });
  it('ignores taps and vertical scrolling', () => {
    expect(swipeStep(10, 0, true)).toBe(0);
    expect(swipeStep(80, 120, true)).toBe(0);
  });
});
