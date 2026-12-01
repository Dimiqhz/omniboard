import type { ChatMessage } from './chat-message.js';

/**
 * A new message was stored (not a resend). `recipientIds` are the channel members at the time of
 * sending, excluding the author.
 */
export class ChatMessageSent {
  constructor(
    readonly message: ChatMessage,
    readonly recipientIds: readonly string[],
  ) {}
}
