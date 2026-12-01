import { describe, expect, it } from 'vitest';
import { InvalidChatPayloadError } from '../errors/invalid-chat-payload.error.js';
import { directChannelKey } from './direct-channel-key.js';

const A = '11111111-1111-4111-8111-111111111111';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('directChannelKey', () => {
  it('is the same whichever side opens the channel', () => {
    expect(directChannelKey(A, B)).toBe(directChannelKey(B, A));
  });

  it('ignores the case of an id', () => {
    expect(directChannelKey(A, B.toUpperCase())).toBe(directChannelKey(A, B));
  });

  it('differs for different pairs', () => {
    expect(directChannelKey(A, B)).not.toBe(
      directChannelKey(A, '33333333-3333-4333-8333-333333333333'),
    );
  });

  it('refuses a conversation with oneself', () => {
    expect(() => directChannelKey(A, A.toUpperCase())).toThrow(InvalidChatPayloadError);
  });
});
