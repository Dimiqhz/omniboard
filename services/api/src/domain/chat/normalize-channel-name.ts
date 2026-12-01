import { InvalidNameError } from '../errors/invalid-name.error.js';
import { normalizeName } from '../name/normalize-name.js';
import { CHANNEL_NAME_MAX_LENGTH } from './chat-limits.js';

const CONTROL_CHARACTER = /\p{Cc}/u;

export function normalizeChannelName(raw: string): string {
  const name = normalizeName(raw, CHANNEL_NAME_MAX_LENGTH, 'Channel name');
  if (CONTROL_CHARACTER.test(name)) {
    throw new InvalidNameError('Channel name must not contain control characters.');
  }
  return name;
}
