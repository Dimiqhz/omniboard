import { createLatestThrottle } from './latest-throttle';

const INTERVAL_MS = 50;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('createLatestThrottle', () => {
  it('sends the first value at once', () => {
    const send = vi.fn<(value: number) => void>();
    createLatestThrottle(send, INTERVAL_MS).submit(1);
    expect(send).toHaveBeenCalledExactlyOnceWith(1);
  });

  it('sends only the latest value of a burst when the interval is over', () => {
    const send = vi.fn<(value: number) => void>();
    const throttle = createLatestThrottle(send, INTERVAL_MS);
    throttle.submit(1);
    throttle.submit(2);
    throttle.submit(3);
    expect(send).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(INTERVAL_MS - 1);
    expect(send).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(send.mock.calls).toEqual([[1], [3]]);
  });

  it('never sends twice within one interval', () => {
    const sentAt: number[] = [];
    const throttle = createLatestThrottle(() => sentAt.push(Date.now()), INTERVAL_MS);
    for (let step = 0; step < 40; step += 1) {
      throttle.submit(step);
      vi.advanceTimersByTime(7);
    }
    vi.advanceTimersByTime(INTERVAL_MS);
    for (let index = 1; index < sentAt.length; index += 1) {
      expect((sentAt[index] ?? 0) - (sentAt[index - 1] ?? 0)).toBeGreaterThanOrEqual(INTERVAL_MS);
    }
  });

  it('sends at once again after a quiet interval', () => {
    const send = vi.fn<(value: number) => void>();
    const throttle = createLatestThrottle(send, INTERVAL_MS);
    throttle.submit(1);
    vi.advanceTimersByTime(INTERVAL_MS);
    throttle.submit(2);
    expect(send.mock.calls).toEqual([[1], [2]]);
  });

  it('drops a pending value on cancel', () => {
    const send = vi.fn<(value: number) => void>();
    const throttle = createLatestThrottle(send, INTERVAL_MS);
    throttle.submit(1);
    throttle.submit(2);
    throttle.cancel();
    vi.advanceTimersByTime(INTERVAL_MS * 2);
    expect(send).toHaveBeenCalledExactlyOnceWith(1);
  });
});
