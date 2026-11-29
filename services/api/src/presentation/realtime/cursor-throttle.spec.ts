import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CursorThrottle } from './cursor-throttle.js';
import { CURSOR_THROTTLE_MS } from './realtime-limits.js';

describe('CursorThrottle', () => {
  const sent: number[] = [];
  let throttle: CursorThrottle<number>;

  beforeEach(() => {
    vi.useFakeTimers();
    sent.length = 0;
    throttle = new CursorThrottle<number>((value) => sent.push(value));
  });

  afterEach(() => {
    throttle.dispose();
    vi.useRealTimers();
  });

  it('sends the first value at once', () => {
    throttle.submit(1);
    expect(sent).toEqual([1]);
  });

  it('holds the values of the interval and sends only the last one when it is over', () => {
    throttle.submit(1);
    throttle.submit(2);
    throttle.submit(3);
    expect(sent).toEqual([1]);

    vi.advanceTimersByTime(CURSOR_THROTTLE_MS - 1);
    expect(sent).toEqual([1]);
    vi.advanceTimersByTime(1);
    expect(sent).toEqual([1, 3]);
  });

  it('sends nothing more once the trailing value is out', () => {
    throttle.submit(1);
    throttle.submit(2);
    vi.advanceTimersByTime(CURSOR_THROTTLE_MS * 10);
    expect(sent).toEqual([1, 2]);
  });

  it('sends a value that comes after a quiet interval at once', () => {
    throttle.submit(1);
    vi.advanceTimersByTime(CURSOR_THROTTLE_MS);
    throttle.submit(2);
    expect(sent).toEqual([1, 2]);
  });

  it('sends at most one value per interval during a long stream', () => {
    const streamMs = CURSOR_THROTTLE_MS * 10;
    for (let elapsedMs = 0; elapsedMs < streamMs; elapsedMs += 1) {
      throttle.submit(elapsedMs);
      vi.advanceTimersByTime(1);
    }
    vi.advanceTimersByTime(CURSOR_THROTTLE_MS);
    expect(sent.length).toBeLessThanOrEqual(10 + 2);
    expect(sent.at(-1)).toBe(streamMs - 1);
  });

  it('keeps the interval after a trailing send: a value right behind it waits', () => {
    throttle.submit(1);
    throttle.submit(2);
    vi.advanceTimersByTime(CURSOR_THROTTLE_MS);
    throttle.submit(3);
    expect(sent).toEqual([1, 2]);
    vi.advanceTimersByTime(CURSOR_THROTTLE_MS);
    expect(sent).toEqual([1, 2, 3]);
  });

  it('drops the waiting value on dispose', () => {
    throttle.submit(1);
    throttle.submit(2);
    throttle.dispose();
    vi.advanceTimersByTime(CURSOR_THROTTLE_MS * 2);
    expect(sent).toEqual([1]);
  });

  it('uses the interval it is given', () => {
    const slow = new CursorThrottle<number>((value) => sent.push(value), 200);
    slow.submit(1);
    slow.submit(2);
    vi.advanceTimersByTime(199);
    expect(sent).toEqual([1]);
    vi.advanceTimersByTime(1);
    expect(sent).toEqual([1, 2]);
    slow.dispose();
  });
});
