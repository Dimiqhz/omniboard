import { CURSOR_THROTTLE_MS } from './realtime-limits.js';

/**
 * Sends the first value at once, then at most one per interval; the latest pending value is sent
 * when the interval ends (trailing edge). Use one instance per connection.
 */
export class CursorThrottle<Value> {
  private lastSentAtMs = Number.NEGATIVE_INFINITY;
  private pending: { readonly value: Value } | undefined;
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly send: (value: Value) => void,
    private readonly intervalMs: number = CURSOR_THROTTLE_MS,
  ) {}

  submit(value: Value): void {
    const waitMs = this.lastSentAtMs + this.intervalMs - Date.now();
    if (this.timer === undefined && waitMs <= 0) {
      this.deliver(value);
      return;
    }
    this.pending = { value };
    this.timer ??= setTimeout(
      () => {
        this.timer = undefined;
        const latest = this.pending;
        this.pending = undefined;
        if (latest !== undefined) this.deliver(latest.value);
      },
      Math.max(waitMs, 0),
    );
  }

  /** Drops the pending value; called when the connection closes. */
  dispose(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    this.pending = undefined;
  }

  private deliver(value: Value): void {
    this.lastSentAtMs = Date.now();
    this.send(value);
  }
}
