const PEER_COLOR_COUNT = 4;
const HASH_MULTIPLIER = 31;

/**
 * Participant color index in the token set (`ob-peer-color--N`), stable for a person across all
 * tabs.
 */
export function peerColorIndex(userId: string): number {
  let hash = 0;
  for (const character of userId) {
    hash = (hash * HASH_MULTIPLIER + character.charCodeAt(0)) >>> 0;
  }
  return hash % PEER_COLOR_COUNT;
}
