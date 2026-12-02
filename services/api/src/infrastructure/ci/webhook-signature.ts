import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const GITHUB_SIGNATURE_PREFIX = 'sha256=';

/**
 * Verifies `X-Hub-Signature-256` (`sha256=` plus hex HMAC-SHA256 of the raw body under the webhook
 * secret) in constant time. A wrong-length header is rejected early, which leaks nothing since the
 * valid length is public.
 */
export function isValidGithubSignature(
  secret: string,
  rawBody: Buffer,
  header: string | undefined,
): boolean {
  if (header === undefined) return false;
  const expected = Buffer.from(
    GITHUB_SIGNATURE_PREFIX + createHmac('sha256', secret).update(rawBody).digest('hex'),
  );
  const received = Buffer.from(header);
  return received.length === expected.length && timingSafeEqual(received, expected);
}

/**
 * Verifies `X-Gitlab-Token`, which is the secret itself, by hashing both sides first so the
 * comparison is constant-time and does not leak the secret's length.
 */
export function isValidGitlabToken(secret: string, header: string | undefined): boolean {
  if (header === undefined) return false;
  const expected = createHash('sha256').update(secret).digest();
  const received = createHash('sha256').update(header).digest();
  return timingSafeEqual(received, expected);
}
