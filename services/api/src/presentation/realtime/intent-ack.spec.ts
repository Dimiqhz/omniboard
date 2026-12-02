import { intentAckSchema, REALTIME_ERROR_CODES } from '@omniboard/contracts';
import { Logger } from '@nestjs/common';
import { beforeAll, describe, expect, it } from 'vitest';
import { ColumnNotEmptyError } from '../../domain/errors/column-not-empty.error.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { InvalidCanvasOperationError } from '../../domain/errors/invalid-canvas-operation.error.js';
import { InvalidPositionError } from '../../domain/errors/invalid-position.error.js';
import { LimitExceededError } from '../../domain/errors/limit-exceeded.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { VersionConflictError } from '../../domain/errors/version-conflict.error.js';
import { WipLimitExceededError } from '../../domain/errors/wip-limit-exceeded.error.js';
import { ackFromError, failAck, okAck } from './intent-ack.js';

const SECRET_TEXT = 'password=hunter2 at /srv/app/secret.ts';

describe('intent acks', () => {
  beforeAll(() => {
    Logger.overrideLogger(false);
  });

  it('okAck without data has no data key', () => {
    expect(okAck()).toEqual({ ok: true });
  });

  it('okAck carries the data', () => {
    expect(okAck({ version: 3 })).toEqual({ ok: true, data: { version: 3 } });
  });

  it.each(REALTIME_ERROR_CODES)('failAck(%s) satisfies the contract with a fixed text', (code) => {
    const ack = failAck(code);
    expect(intentAckSchema.parse(ack)).toEqual(ack);
    expect(ack).toMatchObject({ ok: false, error: { code } });
  });

  it.each([
    ['ForbiddenError', new ForbiddenError(SECRET_TEXT), 'forbidden'],
    ['NotFoundError', new NotFoundError(SECRET_TEXT), 'not_found'],
    ['VersionConflictError', new VersionConflictError(SECRET_TEXT), 'conflict'],
    ['WipLimitExceededError', new WipLimitExceededError(SECRET_TEXT), 'conflict'],
    ['ColumnNotEmptyError', new ColumnNotEmptyError(SECRET_TEXT), 'conflict'],
    ['LimitExceededError', new LimitExceededError(SECRET_TEXT), 'limit_exceeded'],
    ['InvalidPositionError', new InvalidPositionError(SECRET_TEXT), 'invalid_payload'],
    [
      'InvalidCanvasOperationError',
      new InvalidCanvasOperationError(SECRET_TEXT),
      'invalid_payload',
    ],
  ])('maps %s to its code without the exception text', (_name, error, code) => {
    const ack = ackFromError(error, 'card.move');
    expect(ack).toMatchObject({ ok: false, error: { code } });
    expect(JSON.stringify(ack)).not.toContain('hunter2');
  });

  it('answers an unexpected failure with a generic ack and no text of the error', () => {
    const ack = ackFromError(new Error(SECRET_TEXT), 'card.move');
    expect(intentAckSchema.parse(ack)).toEqual(ack);
    expect(ack.ok).toBe(false);
    expect(JSON.stringify(ack)).not.toContain('hunter2');
  });

  it('answers a thrown non-error the same way', () => {
    expect(ackFromError(SECRET_TEXT, 'card.move').ok).toBe(false);
  });
});
