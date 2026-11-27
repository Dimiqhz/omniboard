import { describe, expect, it } from 'vitest';
import { ColumnNotEmptyError } from './column-not-empty.error.js';
import { DomainError } from './domain-error.js';
import { InvalidNameError } from './invalid-name.error.js';
import { InvalidPositionError } from './invalid-position.error.js';
import { InvalidWipLimitError } from './invalid-wip-limit.error.js';
import { LimitExceededError } from './limit-exceeded.error.js';
import { NotFoundError } from './not-found.error.js';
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
  ])('%o is a DomainError with its own code %s', (ErrorClass, code) => {
    const error = new ErrorClass('boom');

    expect(error).toBeInstanceOf(DomainError);
    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe(code);
    expect(error.name).toBe(ErrorClass.name);
    expect(error.message).toBe('boom');
  });
});
