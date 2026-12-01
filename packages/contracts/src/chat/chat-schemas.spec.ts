import { describe, expect, it } from 'vitest';

import { channelNameSchema, channelSummarySchema } from './channel.js';
import { CHAT_HISTORY_MAX_LIMIT, chatHistoryQuerySchema } from './chat-history-query.js';
import {
  CHAT_MESSAGE_CARD_IDS_MAX,
  CHAT_MESSAGE_MENTIONS_MAX,
  chatMessageSchema,
} from './chat-message.js';
import { markChannelReadRequestSchema } from './mark-channel-read.js';
import { openDirectChannelRequestSchema } from './open-direct-channel-request.js';
import { sendChatMessageRequestSchema } from './send-chat-message-request.js';

const id = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';
const otherId = 'c4d81f06-5e72-4a39-9b10-7f3a2e6d8c45';

function uuids(count: number): string[] {
  return Array.from(
    { length: count },
    (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
  );
}

describe('sendChatMessageRequestSchema', () => {
  const valid = { clientMessageId: id, body: 'Привет', mentions: [otherId], cardIds: [] };

  it('accepts a message and keeps the text as written', () => {
    const body = '  два пробела впереди\nи перенос  ';
    expect(sendChatMessageRequestSchema.parse({ ...valid, body }).body).toBe(body);
  });

  it('accepts 4000 characters and rejects 4001', () => {
    expect(
      sendChatMessageRequestSchema.safeParse({ ...valid, body: 'я'.repeat(4000) }).success,
    ).toBe(true);
    expect(
      sendChatMessageRequestSchema.safeParse({ ...valid, body: 'я'.repeat(4001) }).success,
    ).toBe(false);
  });

  it.each([
    ['empty', ''],
    ['blank', ' \t\n'],
    ['with U+0000', 'a\u0000b'],
  ])('rejects a %s body', (_label, body) => {
    expect(sendChatMessageRequestSchema.safeParse({ ...valid, body }).success).toBe(false);
  });

  it('bounds mentions and cards', () => {
    const mentions = (count: number) =>
      sendChatMessageRequestSchema.safeParse({ ...valid, mentions: uuids(count) }).success;
    const cards = (count: number) =>
      sendChatMessageRequestSchema.safeParse({ ...valid, cardIds: uuids(count) }).success;
    expect(mentions(CHAT_MESSAGE_MENTIONS_MAX)).toBe(true);
    expect(mentions(CHAT_MESSAGE_MENTIONS_MAX + 1)).toBe(false);
    expect(cards(CHAT_MESSAGE_CARD_IDS_MAX)).toBe(true);
    expect(cards(CHAT_MESSAGE_CARD_IDS_MAX + 1)).toBe(false);
  });

  it('rejects ids that are not uuids and unknown fields', () => {
    expect(sendChatMessageRequestSchema.safeParse({ ...valid, mentions: ['anna'] }).success).toBe(
      false,
    );
    expect(sendChatMessageRequestSchema.safeParse({ ...valid, clientMessageId: '1' }).success).toBe(
      false,
    );
    expect(sendChatMessageRequestSchema.safeParse({ ...valid, authorId: id }).success).toBe(false);
  });
});

describe('chatMessageSchema', () => {
  it('rejects a message without a positive seq', () => {
    const message = {
      id,
      channelId: otherId,
      seq: 0,
      authorId: id,
      clientMessageId: otherId,
      body: 'x',
      mentions: [],
      cardIds: [],
      createdAt: '2026-11-27T09:30:00.000Z',
    };
    expect(chatMessageSchema.safeParse(message).success).toBe(false);
    expect(chatMessageSchema.safeParse({ ...message, seq: 1 }).success).toBe(true);
  });
});

describe('chatHistoryQuerySchema', () => {
  it('defaults to the largest page and coerces query-string numbers', () => {
    expect(chatHistoryQuerySchema.parse({})).toEqual({ limit: CHAT_HISTORY_MAX_LIMIT });
    expect(chatHistoryQuerySchema.parse({ before: '10', limit: '5' })).toEqual({
      before: 10,
      limit: 5,
    });
    expect(chatHistoryQuerySchema.parse({ after: '3' }).after).toBe(3);
  });

  it.each([
    ['both directions', { before: '5', after: '2' }],
    ['a zero position', { before: '0' }],
    ['a non-number', { after: 'abc' }],
    ['an empty position', { before: '' }],
    ['a fraction', { before: '1.5' }],
    ['a limit of zero', { limit: '0' }],
    ['a limit over the maximum', { limit: String(CHAT_HISTORY_MAX_LIMIT + 1) }],
    ['an unknown key', { offset: '1' }],
  ])('rejects %s', (_label, query) => {
    expect(chatHistoryQuerySchema.safeParse(query).success).toBe(false);
  });
});

describe('markChannelReadRequestSchema', () => {
  it('accepts a positive integer only', () => {
    expect(markChannelReadRequestSchema.safeParse({ seq: 4 }).success).toBe(true);
    for (const seq of [0, -1, 1.5, '4', null]) {
      expect(markChannelReadRequestSchema.safeParse({ seq }).success).toBe(false);
    }
  });
});

describe('channelNameSchema', () => {
  it('trims, and rejects empty names, long names and control characters', () => {
    expect(channelNameSchema.parse('  общий  ')).toBe('общий');
    expect(channelNameSchema.safeParse('   ').success).toBe(false);
    expect(channelNameSchema.safeParse('x'.repeat(81)).success).toBe(false);
    expect(channelNameSchema.safeParse('a\nb').success).toBe(false);
  });
});

describe('channelSummarySchema and openDirectChannelRequestSchema', () => {
  it('rejects a negative unread count', () => {
    const summary = {
      id,
      kind: 'direct',
      projectId: null,
      name: 'Анна',
      peerUserId: otherId,
      lastSeq: 3,
      unread: 1,
      mentionCount: 0,
    };
    expect(channelSummarySchema.safeParse(summary).success).toBe(true);
    expect(channelSummarySchema.safeParse({ ...summary, unread: -1 }).success).toBe(false);
  });

  it('needs a user id', () => {
    expect(openDirectChannelRequestSchema.safeParse({ userId: id }).success).toBe(true);
    expect(openDirectChannelRequestSchema.safeParse({ userId: 'anna' }).success).toBe(false);
  });
});
