import type { Clock } from '../clock.port.js';

export const FIXED_CLOCK_START = new Date('2026-11-26T09:00:00.000Z');

/** Clock that stands still until moved with {@link FixedClock.advanceMs}. */
export class FixedClock implements Clock {
  private current = FIXED_CLOCK_START;

  now(): Date {
    return this.current;
  }

  advanceMs(milliseconds: number): void {
    this.current = new Date(this.current.getTime() + milliseconds);
  }
}
