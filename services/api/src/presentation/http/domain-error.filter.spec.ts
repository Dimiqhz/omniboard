import {
  type ArgumentsHost,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { apiErrorBodySchema } from '@omniboard/contracts';
import { describe, expect, it } from 'vitest';
import { ColumnNotEmptyError } from '../../domain/errors/column-not-empty.error.js';
import type { DomainError } from '../../domain/errors/domain-error.js';
import { ConsentRequiredError } from '../../domain/errors/consent-required.error.js';
import { EmailTakenError } from '../../domain/errors/email-taken.error.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { InvalidCredentialsError } from '../../domain/errors/invalid-credentials.error.js';
import { InvalidEmailError } from '../../domain/errors/invalid-email.error.js';
import { InvalidNameError } from '../../domain/errors/invalid-name.error.js';
import { InvalidPasswordError } from '../../domain/errors/invalid-password.error.js';
import { InvalidPositionError } from '../../domain/errors/invalid-position.error.js';
import { InvalidSessionError } from '../../domain/errors/invalid-session.error.js';
import { InvalidWipLimitError } from '../../domain/errors/invalid-wip-limit.error.js';
import { LimitExceededError } from '../../domain/errors/limit-exceeded.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { RateLimitedError } from '../../domain/errors/rate-limited.error.js';
import { RefreshReuseDetectedError } from '../../domain/errors/refresh-reuse-detected.error.js';
import { VersionConflictError } from '../../domain/errors/version-conflict.error.js';
import { WipLimitExceededError } from '../../domain/errors/wip-limit-exceeded.error.js';
import {
  CORRELATION_ID_HEADER,
  DomainErrorFilter,
  RETRY_AFTER_HEADER,
  mapKnownError,
} from './domain-error.filter.js';
import { ValidationFailedException } from './validation-failed.exception.js';

const SENSITIVE_TEXT = 'secret-token-123 SELECT * FROM users';

interface Captured {
  status: number | undefined;
  body: unknown;
  headers: Record<string, string>;
}

function run(error: unknown, options: { headersSent?: boolean } = {}) {
  const captured: Captured = { status: undefined, body: undefined, headers: {} };
  const logged: unknown[] = [];
  const response = {
    headersSent: options.headersSent ?? false,
    setHeader: (name: string, value: string) => {
      captured.headers[name] = value;
    },
    status: (code: number) => {
      captured.status = code;
      return response;
    },
    json: (body: unknown) => {
      captured.body = body;
    },
  };
  const host = { switchToHttp: () => ({ getResponse: () => response }) } as ArgumentsHost;
  new DomainErrorFilter({ error: (entry: unknown) => logged.push(entry) }).catch(error, host);
  return { captured, logged };
}

const domainCases: readonly (readonly [string, DomainError, number, string])[] = [
  ['NotFoundError', new NotFoundError(SENSITIVE_TEXT), 404, 'NOT_FOUND'],
  ['WipLimitExceededError', new WipLimitExceededError(SENSITIVE_TEXT), 409, 'WIP_LIMIT_EXCEEDED'],
  ['VersionConflictError', new VersionConflictError(SENSITIVE_TEXT), 409, 'VERSION_CONFLICT'],
  ['ColumnNotEmptyError', new ColumnNotEmptyError(SENSITIVE_TEXT), 409, 'COLUMN_NOT_EMPTY'],
  ['LimitExceededError', new LimitExceededError(SENSITIVE_TEXT), 409, 'LIMIT_EXCEEDED'],
  ['InvalidPositionError', new InvalidPositionError(SENSITIVE_TEXT), 422, 'INVALID_POSITION'],
  ['InvalidNameError', new InvalidNameError(SENSITIVE_TEXT), 422, 'VALIDATION_FAILED'],
  ['InvalidWipLimitError', new InvalidWipLimitError(SENSITIVE_TEXT), 422, 'VALIDATION_FAILED'],
  ['InvalidEmailError', new InvalidEmailError(SENSITIVE_TEXT), 422, 'VALIDATION_FAILED'],
  ['InvalidPasswordError', new InvalidPasswordError(SENSITIVE_TEXT), 422, 'VALIDATION_FAILED'],
];

const authCases: readonly (readonly [string, DomainError, number, string])[] = [
  [
    'InvalidCredentialsError',
    new InvalidCredentialsError(SENSITIVE_TEXT),
    401,
    'INVALID_CREDENTIALS',
  ],
  ['EmailTakenError', new EmailTakenError(SENSITIVE_TEXT), 409, 'EMAIL_TAKEN'],
  ['ConsentRequiredError', new ConsentRequiredError(SENSITIVE_TEXT), 400, 'VALIDATION_FAILED'],
  ['InvalidSessionError', new InvalidSessionError(SENSITIVE_TEXT), 401, 'INVALID_SESSION'],
  [
    'RefreshReuseDetectedError',
    new RefreshReuseDetectedError(SENSITIVE_TEXT),
    401,
    'REFRESH_REUSE_DETECTED',
  ],
  ['ForbiddenError', new ForbiddenError(SENSITIVE_TEXT), 403, 'FORBIDDEN'],
];

describe('DomainErrorFilter', () => {
  it.each(domainCases)('maps %s to status %i with code %s', (_name, error, status, code) => {
    const { captured, logged } = run(error);

    expect(captured.status).toBe(status);
    expect(apiErrorBodySchema.parse(captured.body).error.code).toBe(code);
    expect(JSON.stringify(captured.body)).not.toContain('secret-token');
    expect(logged).toEqual([]);
  });

  it.each(authCases)('maps %s to status %i with code %s', (_name, error, status, code) => {
    const { captured, logged } = run(error);

    expect(captured.status).toBe(status);
    expect(captured.body).toEqual({ error: { code, message: expect.any(String) as string } });
    expect(JSON.stringify(captured.body)).not.toContain('secret-token');
    expect(logged).toEqual([]);
  });

  it('answers 429 RATE_LIMITED with Retry-After from the error and no internal text', () => {
    const { captured, logged } = run(new RateLimitedError(SENSITIVE_TEXT, 37));

    expect(captured.status).toBe(429);
    expect(captured.body).toMatchObject({ error: { code: 'RATE_LIMITED' } });
    expect(captured.headers[RETRY_AFTER_HEADER]).toBe('37');
    expect(JSON.stringify(captured.body)).not.toContain('secret-token');
    expect(logged).toEqual([]);
  });

  it('sets no Retry-After on other errors', () => {
    expect(run(new ForbiddenError('x')).captured.headers[RETRY_AFTER_HEADER]).toBeUndefined();
  });

  it('answers 503 SERVICE_UNAVAILABLE for a ServiceUnavailableException, with fixed text', () => {
    const { captured } = run(new ServiceUnavailableException(SENSITIVE_TEXT));

    expect(captured.status).toBe(503);
    expect(captured.body).toMatchObject({ error: { code: 'SERVICE_UNAVAILABLE' } });
    expect(JSON.stringify(captured.body)).not.toContain('secret-token');
  });

  it('gives a wrong password and an unknown account the same refusal', () => {
    expect(mapKnownError(new InvalidCredentialsError('wrong password'))).toEqual(
      mapKnownError(new InvalidCredentialsError('no such account')),
    );
  });

  it('maps the 503 of the rate limit guard, so a page can show it', () => {
    expect(mapKnownError(new ServiceUnavailableException())).toMatchObject({ status: 503 });
  });

  it('maps no error that is not a domain error', () => {
    expect(mapKnownError(new Error('boom'))).toBeUndefined();
    expect(mapKnownError('boom')).toBeUndefined();
  });

  it('answers a ValidationFailedException with 400 and the field paths only', () => {
    const { captured } = run(new ValidationFailedException(['name', 'items.0.id']));

    expect(captured.status).toBe(400);
    const { error } = apiErrorBodySchema.parse(captured.body);
    expect(error.code).toBe('VALIDATION_FAILED');
    expect(error.message).toContain('name, items.0.id');
  });

  it('answers a body-parser JSON syntax error (BadRequestException) with a fixed 400 text', () => {
    const { captured } = run(new BadRequestException(`Unexpected token ${SENSITIVE_TEXT}`));

    expect(captured.status).toBe(400);
    expect(apiErrorBodySchema.parse(captured.body).error.code).toBe('VALIDATION_FAILED');
    expect(JSON.stringify(captured.body)).not.toContain('secret-token');
  });

  it('answers a Nest NotFoundException with 404 NOT_FOUND without echoing the path', () => {
    const { captured } = run(new NotFoundException(`Cannot GET /${SENSITIVE_TEXT}`));

    expect(captured.status).toBe(404);
    expect(apiErrorBodySchema.parse(captured.body).error.code).toBe('NOT_FOUND');
    expect(JSON.stringify(captured.body)).not.toContain('secret-token');
  });

  it('answers a body-parser entity.too.large error with 413 PAYLOAD_TOO_LARGE', () => {
    const tooLarge = Object.assign(new Error('request entity too large'), {
      status: 413,
      expose: true,
      type: 'entity.too.large',
    });

    const { captured } = run(tooLarge);

    expect(captured.status).toBe(413);
    expect(apiErrorBodySchema.parse(captured.body).error.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('keeps the status of another client error and uses a fixed text', () => {
    const { captured } = run(new ForbiddenException(SENSITIVE_TEXT));

    expect(captured.status).toBe(403);
    expect(apiErrorBodySchema.parse(captured.body).error.code).toBe('VALIDATION_FAILED');
    expect(JSON.stringify(captured.body)).not.toContain('secret-token');
  });

  it('answers an unknown error with 500 INTERNAL, no message or stack, and logs class and correlation id', () => {
    const failure = new TypeError(SENSITIVE_TEXT);

    const { captured, logged } = run(failure);

    expect(captured.status).toBe(500);
    expect(apiErrorBodySchema.parse(captured.body)).toEqual({
      error: { code: 'INTERNAL', message: 'Внутренняя ошибка сервера' },
    });
    const correlationId = captured.headers[CORRELATION_ID_HEADER];
    expect(correlationId).toMatch(/^[0-9a-f-]{36}$/);
    expect(logged).toEqual([{ event: 'unhandled_error', errorClass: 'TypeError', correlationId }]);
    expect(JSON.stringify(logged)).not.toContain('secret-token');
    expect(JSON.stringify(captured)).not.toContain('secret-token');
    expect(JSON.stringify(captured)).not.toContain(' at ');
  });

  it('answers a thrown non-Error value with 500 and logs only its type', () => {
    const { captured, logged } = run(SENSITIVE_TEXT);

    expect(captured.status).toBe(500);
    expect(logged).toEqual([
      expect.objectContaining({ event: 'unhandled_error', errorClass: 'string' }),
    ]);
    expect(JSON.stringify(logged)).not.toContain('secret-token');
  });

  it('does nothing when the response has already been sent', () => {
    const { captured, logged } = run(new NotFoundError('x'), { headersSent: true });

    expect(captured.status).toBeUndefined();
    expect(captured.body).toBeUndefined();
    expect(logged).toEqual([]);
  });
});
