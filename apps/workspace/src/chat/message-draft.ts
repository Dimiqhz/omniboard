import { CHAT_MESSAGE_CARD_IDS_MAX, CHAT_MESSAGE_MENTIONS_MAX } from '@omniboard/contracts';
import type { MessageDraft } from './chat-realtime';

/**
 * Builds the draft to send, with mentions and cards as id lists limited to those still present in
 * the text. Returns null for empty text.
 */
export function buildDraft(
  value: string,
  mentionNames: ReadonlyMap<string, string>,
  cardKeys: ReadonlyMap<string, string>,
): MessageDraft | null {
  const body = value.trim();
  if (body === '') return null;
  const mentions = [...mentionNames]
    .filter(([, name]) => body.includes(`@${name}`))
    .map(([userId]) => userId)
    .slice(0, CHAT_MESSAGE_MENTIONS_MAX);
  const cardIds = [...cardKeys]
    .filter(([, key]) => body.includes(key))
    .map(([cardId]) => cardId)
    .slice(0, CHAT_MESSAGE_CARD_IDS_MAX);
  return { body, mentions, cardIds };
}
