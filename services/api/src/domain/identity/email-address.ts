import { InvalidEmailError } from '../errors/invalid-email.error.js';

export const EMAIL_MAX_LENGTH = 254;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;

/** The form in which emails are stored and compared: trimmed and lower-case. */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Normalizes `raw` and rejects it if it is not an email address or is too long. */
export function parseEmail(raw: string): string {
  const email = normalizeEmail(raw);
  if (email.length > EMAIL_MAX_LENGTH || !EMAIL_PATTERN.test(email)) {
    throw new InvalidEmailError('Email address is malformed.');
  }
  return email;
}
