import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startSessionWatch } from './session-watch.js';

const START_MS = Date.parse('2026-11-29T09:00:00.000Z');
const RECHECK_MS = 1000;

describe('startSessionWatch', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START_MS);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function watch(
    expiresInMs: number,
    onRecheck: () => Promise<void> = () => Promise.resolve(),
    recheckIntervalMs = RECHECK_MS,
  ) {
    const onExpired = vi.fn();
    const stop = startSessionWatch({
      expiresAtMs: START_MS + expiresInMs,
      recheckIntervalMs,
      nowMs: () => Date.now(),
      onExpired,
      onRecheck,
    });
    return { onExpired, stop };
  }

  it('calls onExpired once, exactly when the token expires', async () => {
    const { onExpired } = watch(5000);

    await vi.advanceTimersByTimeAsync(4999);
    expect(onExpired).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(onExpired).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it('calls onExpired at once for a token that has already expired', () => {
    const { onExpired } = watch(-1);

    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it('waits again when the token outlives the largest timer delay', async () => {
    const { onExpired } = watch(2 ** 31 + 5000, undefined, 2 ** 31 - 1);

    await vi.advanceTimersByTimeAsync(2 ** 31 - 1);
    expect(onExpired).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5001);
    expect(onExpired).toHaveBeenCalledTimes(1);
  });

  it('rechecks every interval and does not start a run while the previous one is pending', async () => {
    let finish: () => void = () => undefined;
    const onRecheck = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    watch(60_000, onRecheck);

    await vi.advanceTimersByTimeAsync(RECHECK_MS * 3);
    expect(onRecheck).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(RECHECK_MS);
    expect(onRecheck).toHaveBeenCalledTimes(2);
  });

  it('keeps rechecking after a run fails', async () => {
    const onRecheck = vi.fn(() => Promise.reject(new Error('store down')));
    watch(60_000, onRecheck);

    await vi.advanceTimersByTimeAsync(RECHECK_MS * 3);

    expect(onRecheck).toHaveBeenCalledTimes(3);
  });

  it('stops both timers', async () => {
    const onRecheck = vi.fn(() => Promise.resolve());
    const { onExpired, stop } = watch(5000, onRecheck);

    stop();
    await vi.advanceTimersByTimeAsync(60_000);

    expect(onExpired).not.toHaveBeenCalled();
    expect(onRecheck).not.toHaveBeenCalled();
  });
});
