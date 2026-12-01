import { DomainError } from './domain-error.js';

/**
 * A well-formed chat request that cannot be applied (e.g. a mention outside the channel, a card of
 * another project, a read position past the last message, a conversation with oneself). Nothing is
 * stored.
 */
export class InvalidChatPayloadError extends DomainError {
  readonly code = 'INVALID_CHAT_PAYLOAD';
}
