import {
  CHANNEL_NAME_MAX_LENGTH as CONTRACT_CHANNEL_NAME_MAX_LENGTH,
  CHAT_MESSAGE_BODY_MAX_LENGTH as CONTRACT_BODY_MAX_LENGTH,
  CHAT_MESSAGE_CARD_IDS_MAX as CONTRACT_CARD_IDS_MAX,
  CHAT_MESSAGE_MENTIONS_MAX as CONTRACT_MENTIONS_MAX,
  PROJECT_CHANNELS_MAX as CONTRACT_PROJECT_CHANNELS_MAX,
} from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import {
  CHANNEL_NAME_MAX_LENGTH,
  CHAT_MESSAGE_BODY_MAX_LENGTH,
  CHAT_MESSAGE_CARD_IDS_MAX,
  CHAT_MESSAGE_MENTIONS_MAX,
  PROJECT_CHANNELS_MAX,
} from './chat-limits.js';

describe('chat domain limits', () => {
  it('equal the limits validated at the boundary', () => {
    expect({
      body: CHAT_MESSAGE_BODY_MAX_LENGTH,
      cards: CHAT_MESSAGE_CARD_IDS_MAX,
      mentions: CHAT_MESSAGE_MENTIONS_MAX,
      channelName: CHANNEL_NAME_MAX_LENGTH,
      channels: PROJECT_CHANNELS_MAX,
    }).toEqual({
      body: CONTRACT_BODY_MAX_LENGTH,
      cards: CONTRACT_CARD_IDS_MAX,
      mentions: CONTRACT_MENTIONS_MAX,
      channelName: CONTRACT_CHANNEL_NAME_MAX_LENGTH,
      channels: CONTRACT_PROJECT_CHANNELS_MAX,
    });
  });
});
