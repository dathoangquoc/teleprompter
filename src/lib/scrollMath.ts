export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function maxScrollOffset(textHeight: number, viewportHeight: number, guidePercent: number): number {
  if (textHeight <= 0) return 0;
  // Keep at least 70% trailing space, expanding for guides higher on the screen.
  const trailingPercent = Math.max(70, 100 - guidePercent);
  return textHeight + (viewportHeight * (guidePercent + trailingPercent - 100)) / 100;
}

export function scrollSpeed(distance: number, words: number, wpm: number): number {
  return (wpm / 60) * (distance / Math.max(words, 1));
}

export function remainingReadSeconds(progress: number, words: number, wpm: number): number {
  return wpm > 0 ? Math.ceil(((1 - clamp(progress, 0, 1)) * words * 60) / wpm) : 0;
}

export function offsetFromProgress(progress: number, maxOffset: number): number {
  return clamp(progress, 0, 1) * maxOffset;
}

export function progressFromOffset(offset: number, maxOffset: number): number {
  return maxOffset > 0 ? clamp(offset / maxOffset, 0, 1) : 0;
}

export function retakeOffset(offset: number, deltaLines: number, fontSize: number, lineHeight: number, maxOffset: number): number {
  return clamp(offset + deltaLines * 1.5 * fontSize * lineHeight, 0, maxOffset);
}

export function activeBlockAt(tops: readonly number[], offset: number): number {
  if (!tops.length) return -1;
  let low = 0;
  let high = tops.length;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (tops[mid] <= offset) low = mid + 1;
    else high = mid;
  }
  return Math.max(0, low - 1);
}

export function elapsedSeconds(now: number, last: number): number {
  return clamp((now - last) / 1000, 0, 0.1);
}

export function smoothVelocity(current: number, target: number, dt: number): number {
  return target + (current - target) * Math.exp(-dt / 0.12);
}
