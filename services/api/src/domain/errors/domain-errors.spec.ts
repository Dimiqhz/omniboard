import { describe, expect, it } from 'vitest';
import { ConsentRequiredError } from './consent-required.error.js';
import { ColumnNotEmptyError } from './column-not-empty.error.js';
import { DomainError } from './domain-error.js';
import { EmailTakenError } from './email-taken.error.js';
import { ForbiddenError } from './forbidden.error.js';
import { InvalidCredentialsError } from './invalid-credentials.error.js';
import { InvalidEmailError } from './invalid-email.error.js';
import { InvalidNameError } from './invalid-name.error.js';
import { InvalidPasswordError } from './invalid-password.error.js';
import { InvalidPositionError } from './invalid-position.error.js';
import { InvalidWipLimitError } from './invalid-wip-limit.error.js';
import { InvalidSessionError } from './invalid-session.error.js';
import { LimitExceededError } from './limit-exceeded.error.js';
import { NotFoundError } from './not-found.error.js';
import { RateLimitedError } from './rate-limited.error.js';
import { RefreshReuseDetectedError } from './refresh-reuse-detected.error.js';
import { VersionConflictError } from './version-conflict.error.js';
import { WipLimitExceededError } from './wip-limit-exceeded.error.js';

describe('domain errors', () => {
  it.each([
    [NotFoundError, 'NOT_FOUND'],
    [WipLimitExceededError, 'WIP_LIMIT_EXCEEDED'],
    [VersionConflictError, 'VERSION_CONFLICT'],
    [ColumnNotEmptyError, 'COLUMN_NOT_EMPTY'],
    [InvalidPositionError, 'INVALID_POSITION'],
    [LimitExceededError, 'LIMIT_EXCEEDED'],
    [InvalidNameError, 'INVALID_NAME'],
    [InvalidWipLimitError, 'INVALID_WIP_LIMIT'],
    [InvalidCredentialsError, 'INVALID_CREDENTIALS'],
    [InvalidSessionError, 'INVALID_SESSION'],
    [RefreshReuseDetectedError, 'REFRESH_REUSE_DETECTED'],
    [ForbiddenError, 'FORBIDDEN'],
    [EmailTakenError, 'EMAIL_TAKEN'],
    [ConsentRequiredError, 'CONSENT_REQUIRED'],
    [InvalidEmailError, 'INVALID_EMAIL'],
    [InvalidPasswordError, 'INVALID_PASSWORD'],
  ])('%o is a DomainError with its own code %s', (ErrorClass, code) => {
    const error = new ErrorClass('boom');

    expect(error).toBeInstanceOf(DomainError);
    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe(code);
    expect(error.name).toBe(ErrorClass.name);
    expect(error.message).toBe('boom');
  });

  it('RateLimitedError carries the wait and its own code', () => {
    const error = new RateLimitedError('slow down', 42);

    expect(error).toBeInstanceOf(DomainError);
    expect(error.code).toBe('RATE_LIMITED');
    expect(error.retryAfterSeconds).toBe(42);
  });
});
