import { describe, expect, it } from 'vitest';
import { TypingThrottle } from './typing-throttle.js';

const CHANNEL = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

describe('TypingThrottle', () => {
  it('lets the first one through and holds the rest of the interval', () => {
    const throttle = new TypingThrottle(2000);

    expect(throttle.tryPass(CHANNEL, 10_000)).toBe(true);
    expect(throttle.tryPass(CHANNEL, 10_001)).toBe(false);
    expect(throttle.tryPass(CHANNEL, 11_999)).toBe(false);
    expect(throttle.tryPass(CHANNEL, 12_000)).toBe(true);
  });

  it('counts the interval from the last one that passed, not from the held ones', () => {
    const throttle = new TypingThrottle(2000);
    throttle.tryPass(CHANNEL, 0);

    throttle.tryPass(CHANNEL, 1500);

    expect(throttle.tryPass(CHANNEL, 2000)).toBe(true);
  });

  it('keeps a separate interval per channel', () => {
    const throttle = new TypingThrottle(2000);
    throttle.tryPass(CHANNEL, 0);

    expect(throttle.tryPass(OTHER, 1)).toBe(true);
  });

  it('starts over for a channel that was forgotten', () => {
    const throttle = new TypingThrottle(2000);
    throttle.tryPass(CHANNEL, 0);

    throttle.forget(CHANNEL);

    expect(throttle.tryPass(CHANNEL, 1)).toBe(true);
  });
});
