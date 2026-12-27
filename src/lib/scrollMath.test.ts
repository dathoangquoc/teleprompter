import { describe, expect, it } from 'vitest';
import {
  activeBlockAt, elapsedSeconds, maxScrollOffset, offsetFromProgress, progressFromOffset,
  remainingReadSeconds, retakeOffset, scrollSpeed, smoothVelocity,
} from './scrollMath';

describe('prompter scroll math', () => {
  it('aligns the first line with the guide and scrolls the last line behind it, even at a low guide', () => {
    expect(maxScrollOffset(1500, 1000, 30)).toBe(1500);
    expect(maxScrollOffset(1500, 1000, 60)).toBe(1800);
    expect(maxScrollOffset(100, 1000, 15)).toBe(100);
    expect(maxScrollOffset(0, 1000, 60)).toBe(0);
  });

  it('preserves estimated reading time when the script reflows', () => {
    expect(scrollSpeed(1500, 300, 120)).toBe(10);
    expect(scrollSpeed(3000, 300, 120)).toBe(20);
    expect(remainingReadSeconds(0.5, 300, 120)).toBe(75);
    expect(scrollSpeed(900, 0, 120)).toBe(1800);
    expect(remainingReadSeconds(0, 0, 120)).toBe(0);
    expect(remainingReadSeconds(0.5, 300, 0)).toBe(0);
  });

  it('clamps seek and retake and is safe with no scrollable content', () => {
    expect(offsetFromProgress(0.25, 800)).toBe(200);
    expect(offsetFromProgress(2, 800)).toBe(800);
    expect(progressFromOffset(200, 800)).toBe(0.25);
    expect(progressFromOffset(-10, 800)).toBe(0);
    expect(progressFromOffset(0, 0)).toBe(0);
    expect(retakeOffset(300, -1, 40, 1.5, 800)).toBe(210);
    expect(retakeOffset(30, -1, 40, 1.5, 800)).toBe(0);
    expect(retakeOffset(790, 1, 40, 1.5, 800)).toBe(800);
  });

  it('selects the last block reached by the guide', () => {
    const tops = [0, 120, 330];
    expect(activeBlockAt([], 200)).toBe(-1);
    expect(activeBlockAt(tops, 119)).toBe(0);
    expect(activeBlockAt(tops, 120)).toBe(1);
    expect(activeBlockAt(tops, 700)).toBe(2);
  });

  it('caps time steps and smooths independently of frame rate', () => {
    expect(elapsedSeconds(5000, 0)).toBe(0.1);
    expect(elapsedSeconds(10, 20)).toBe(0);
    const halfFrame = smoothVelocity(0, 20, 0.008);
    expect(smoothVelocity(halfFrame, 20, 0.008)).toBeCloseTo(smoothVelocity(0, 20, 0.016));
    expect(smoothVelocity(20, 0, 0.016)).toBeLessThan(20);
  });
});
