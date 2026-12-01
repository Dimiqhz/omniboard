import { CHAT_TYPING_THROTTLE_MS } from './realtime-limits.js';

/**
 * Per-connection throttle allowing one `chat.typing` per channel per interval. Its size is bounded
 * because channels are forgotten when their rooms are left.
 */
export class TypingThrottle {
  private readonly lastSentAtMs = new Map<string, number>();

  constructor(private readonly intervalMs: number = CHAT_TYPING_THROTTLE_MS) {}

  /**
   * Returns `true` and records the time if the interval since the last passed event has elapsed.
   */
  tryPass(channelId: string, nowMs: number): boolean {
    const last = this.lastSentAtMs.get(channelId);
    if (last !== undefined && nowMs - last < this.intervalMs) return false;
    this.lastSentAtMs.set(channelId, nowMs);
    return true;
  }

  forget(channelId: string): void {
    this.lastSentAtMs.delete(channelId);
  }
}
