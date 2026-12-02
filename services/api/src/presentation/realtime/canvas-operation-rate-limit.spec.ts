import { describe, expect, it } from 'vitest';
import { CanvasOperationRateLimit } from './canvas-operation-rate-limit.js';
import { CANVAS_OPERATION_WINDOW_MS, CANVAS_OPERATIONS_PER_WINDOW } from './realtime-limits.js';

const START_MS = 1_000_000;

function acquireMany(limit: CanvasOperationRateLimit, count: number, nowMs: number): boolean[] {
  return Array.from({ length: count }, () => limit.tryAcquire(nowMs));
}

describe('CanvasOperationRateLimit', () => {
  it('lets the configured number of operations through in a window and refuses the rest', () => {
    const limit = new CanvasOperationRateLimit();
    const results = acquireMany(limit, CANVAS_OPERATIONS_PER_WINDOW + 5, START_MS);
    expect(results.filter(Boolean)).toHaveLength(CANVAS_OPERATIONS_PER_WINDOW);
    expect(results.slice(CANVAS_OPERATIONS_PER_WINDOW)).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it('refuses until the window is over, then starts a new one', () => {
    const limit = new CanvasOperationRateLimit(2, CANVAS_OPERATION_WINDOW_MS);
    expect(acquireMany(limit, 3, START_MS)).toEqual([true, true, false]);
    expect(limit.tryAcquire(START_MS + CANVAS_OPERATION_WINDOW_MS - 1)).toBe(false);
    expect(acquireMany(limit, 3, START_MS + CANVAS_OPERATION_WINDOW_MS)).toEqual([
      true,
      true,
      false,
    ]);
  });

  it('keeps the counts of two connections apart', () => {
    const first = new CanvasOperationRateLimit(1, CANVAS_OPERATION_WINDOW_MS);
    const second = new CanvasOperationRateLimit(1, CANVAS_OPERATION_WINDOW_MS);
    expect(first.tryAcquire(START_MS)).toBe(true);
    expect(first.tryAcquire(START_MS)).toBe(false);
    expect(second.tryAcquire(START_MS)).toBe(true);
  });
});
