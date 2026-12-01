import { InvalidChatPayloadError } from '../errors/invalid-chat-payload.error.js';

/**
 * Rejects a `requestedSeq` past the newest message (`lastSeq`), which would mark unsent messages as
 * read. Forward-only movement is enforced atomically by the store.
 */
export function assertReadPositionExists(requestedSeq: number, lastSeq: number): void {
  if (requestedSeq > lastSeq) {
    throw new InvalidChatPayloadError('The read position is past the last message of the channel.');
  }
}
