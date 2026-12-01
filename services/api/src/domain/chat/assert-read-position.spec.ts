import { describe, expect, it } from 'vitest';
import { InvalidChatPayloadError } from '../errors/invalid-chat-payload.error.js';
import { assertReadPositionExists } from './assert-read-position.js';

describe('assertReadPositionExists', () => {
  it('accepts a position inside the channel and the last message exactly', () => {
    expect(() => {
      assertReadPositionExists(1, 10);
      assertReadPositionExists(10, 10);
    }).not.toThrow();
  });

  it('refuses a position past the last message', () => {
    expect(() => {
      assertReadPositionExists(11, 10);
    }).toThrow(InvalidChatPayloadError);
  });

  it('refuses any position in an empty channel', () => {
    expect(() => {
      assertReadPositionExists(1, 0);
    }).toThrow(InvalidChatPayloadError);
  });
});
