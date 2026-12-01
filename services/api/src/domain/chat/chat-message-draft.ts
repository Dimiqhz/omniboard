import { InvalidChatPayloadError } from '../errors/invalid-chat-payload.error.js';
import {
  CHAT_MESSAGE_BODY_MAX_LENGTH,
  CHAT_MESSAGE_CARD_IDS_MAX,
  CHAT_MESSAGE_MENTIONS_MAX,
} from './chat-limits.js';

const NUL = '\u0000';

/** A message to be posted, before the channel assigns it a position. */
export interface ChatMessageDraft {
  readonly channelId: string;
  readonly authorId: string;
  readonly clientMessageId: string;
  readonly body: string;
  readonly mentions: readonly string[];
  readonly cardIds: readonly string[];
}

function uniqueIds(ids: readonly string[], max: number, subject: string): string[] {
  const unique = [...new Set(ids)];
  if (unique.length > max) {
    throw new InvalidChatPayloadError(`A message has at most ${String(max)} ${subject}.`);
  }
  return unique;
}

/**
 * Validates a message: not blank, within the length limit, no U+0000, bounded and duplicate-free
 * lists. The text is stored as written.
 */
export function createChatMessageDraft(input: ChatMessageDraft): ChatMessageDraft {
  const { body } = input;
  if (body.trim().length === 0) throw new InvalidChatPayloadError('A message must not be blank.');
  if (body.length > CHAT_MESSAGE_BODY_MAX_LENGTH) {
    throw new InvalidChatPayloadError(
      `A message has at most ${String(CHAT_MESSAGE_BODY_MAX_LENGTH)} characters.`,
    );
  }
  if (body.includes(NUL)) throw new InvalidChatPayloadError('A message must not contain U+0000.');
  return {
    ...input,
    mentions: uniqueIds(input.mentions, CHAT_MESSAGE_MENTIONS_MAX, 'mentions'),
    cardIds: uniqueIds(input.cardIds, CHAT_MESSAGE_CARD_IDS_MAX, 'cards'),
  };
}
