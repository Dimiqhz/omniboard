import { CANVAS_OPERATION_WINDOW_MS, CANVAS_OPERATIONS_PER_WINDOW } from './realtime-limits.js';

/**
 * In-memory fixed window per connection: the first `maxPerWindow` operations pass and the rest are
 * refused until it ends. It bounds how much one socket can demand of the canvas row lock.
 */
export class CanvasOperationRateLimit {
  private windowStartMs = Number.NEGATIVE_INFINITY;
  private used = 0;

  constructor(
    private readonly maxPerWindow: number = CANVAS_OPERATIONS_PER_WINDOW,
    private readonly windowMs: number = CANVAS_OPERATION_WINDOW_MS,
  ) {}

  tryAcquire(nowMs: number): boolean {
    if (nowMs - this.windowStartMs >= this.windowMs) {
      this.windowStartMs = nowMs;
      this.used = 0;
    }
    if (this.used >= this.maxPerWindow) return false;
    this.used += 1;
    return true;
  }
}
