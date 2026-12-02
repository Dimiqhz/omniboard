import { PIPELINE_COMMIT_MESSAGE_MAX_LENGTH } from '@omniboard/contracts';

/**
 * Input beyond this length is dropped before the code-point split, bounding the cost of a hostile
 * message.
 */
const MAX_INPUT_LENGTH = 4 * PIPELINE_COMMIT_MESSAGE_MAX_LENGTH;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;

/**
 * Removes control characters except line breaks and tabs from a commit message and cuts it to
 * {@link PIPELINE_COMMIT_MESSAGE_MAX_LENGTH} characters without splitting a surrogate pair.
 */
export function clipCommitMessage(message: string): string {
  const cleaned = message.slice(0, MAX_INPUT_LENGTH).replace(CONTROL_CHARACTERS, '');
  return Array.from(cleaned).slice(0, PIPELINE_COMMIT_MESSAGE_MAX_LENGTH).join('');
}
