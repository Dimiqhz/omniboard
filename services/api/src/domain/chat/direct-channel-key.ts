import { InvalidChatPayloadError } from '../errors/invalid-chat-payload.error.js';

/**
 * Key of the direct channel of two people, independent of argument order so a pair has one channel.
 * Ids are compared in lower case.
 */
export function directChannelKey(userId: string, peerId: string): string {
  const [first, second] = [userId.toLowerCase(), peerId.toLowerCase()].sort();
  if (first === second) {
    throw new InvalidChatPayloadError('A direct channel needs two different people.');
  }
  return `${first ?? ''}:${second ?? ''}`;
}
