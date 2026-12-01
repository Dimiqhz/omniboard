import { describe, expect, it } from 'vitest';
import { InvalidChatPayloadError } from '../errors/invalid-chat-payload.error.js';
import { createChatMessageDraft, type ChatMessageDraft } from './chat-message-draft.js';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

function draft(overrides: Partial<ChatMessageDraft> = {}): ChatMessageDraft {
  return {
    channelId: A,
    authorId: A,
    clientMessageId: B,
    body: 'Привет',
    mentions: [],
    cardIds: [],
    ...overrides,
  };
}

function ids(count: number): string[] {
  return Array.from(
    { length: count },
    (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
  );
}

describe('createChatMessageDraft', () => {
  it('keeps the text exactly as written', () => {
    const body = '  строка\n\tещё  ';
    expect(createChatMessageDraft(draft({ body })).body).toBe(body);
  });

  it('accepts a body of exactly 4000 characters', () => {
    expect(createChatMessageDraft(draft({ body: 'я'.repeat(4000) })).body).toHaveLength(4000);
  });

  it.each([
    ['empty', ''],
    ['blank', ' \n\t '],
    ['over the limit', 'я'.repeat(4001)],
    ['containing U+0000', 'до\u0000после'],
  ])('rejects a body that is %s', (_label, body) => {
    expect(() => createChatMessageDraft(draft({ body }))).toThrow(InvalidChatPayloadError);
  });

  it('removes repeated mentions and cards, keeping the first occurrence in order', () => {
    const result = createChatMessageDraft(draft({ mentions: [B, A, B], cardIds: [A, A] }));
    expect(result.mentions).toEqual([B, A]);
    expect(result.cardIds).toEqual([A]);
  });

  it('bounds the number of distinct mentions and cards', () => {
    expect(
      createChatMessageDraft(draft({ mentions: ids(20), cardIds: ids(10) })).cardIds,
    ).toHaveLength(10);
    expect(() => createChatMessageDraft(draft({ mentions: ids(21) }))).toThrow(
      InvalidChatPayloadError,
    );
    expect(() => createChatMessageDraft(draft({ cardIds: ids(11) }))).toThrow(
      InvalidChatPayloadError,
    );
  });

  it('counts distinct ids, so a repeated id does not use up the bound', () => {
    expect(
      createChatMessageDraft(draft({ cardIds: [...ids(10), ...ids(10)] })).cardIds,
    ).toHaveLength(10);
  });
});
