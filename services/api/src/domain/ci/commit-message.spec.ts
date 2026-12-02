import { PIPELINE_COMMIT_MESSAGE_MAX_LENGTH } from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import { clipCommitMessage } from './commit-message.js';

describe('clipCommitMessage', () => {
  it('keeps a short message with its line breaks and tabs', () => {
    expect(clipCommitMessage('feat: add\n\n\tbody')).toBe('feat: add\n\n\tbody');
  });

  it('cuts to the maximum length and keeps a message of exactly that length', () => {
    const exact = 'я'.repeat(PIPELINE_COMMIT_MESSAGE_MAX_LENGTH);
    expect(clipCommitMessage(exact)).toBe(exact);
    expect(clipCommitMessage(`${exact}я`)).toBe(exact);
  });

  it('does not split a surrogate pair', () => {
    const clipped = clipCommitMessage('😀'.repeat(PIPELINE_COMMIT_MESSAGE_MAX_LENGTH + 5));
    expect(Array.from(clipped)).toHaveLength(PIPELINE_COMMIT_MESSAGE_MAX_LENGTH);
    expect(clipped).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
  });

  it('removes control characters other than line breaks and tabs', () => {
    expect(clipCommitMessage('a\u0000b\u001b[31mc\u007fd')).toBe('ab[31mcd');
  });

  it('is cheap on a megabyte of input', () => {
    expect(clipCommitMessage('x'.repeat(1_000_000))).toHaveLength(
      PIPELINE_COMMIT_MESSAGE_MAX_LENGTH,
    );
  });
});
