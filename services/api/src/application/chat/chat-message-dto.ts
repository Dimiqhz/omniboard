import type { ChatMessage as ChatMessageDto } from '@omniboard/contracts';
import type { ChatMessage } from '../../domain/chat/chat-message.js';

export function toChatMessageDto(message: ChatMessage): ChatMessageDto {
  return {
    id: message.id,
    channelId: message.channelId,
    seq: message.seq,
    authorId: message.authorId,
    clientMessageId: message.clientMessageId,
    body: message.body,
    mentions: [...message.mentions],
    cardIds: [...message.cardIds],
    createdAt: message.createdAt.toISOString(),
  };
}
