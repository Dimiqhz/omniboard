import { Logger } from '@nestjs/common';
import type { IntentAck, RealtimeErrorCode } from '@omniboard/contracts';
import { ColumnNotEmptyError } from '../../domain/errors/column-not-empty.error.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { InvalidPositionError } from '../../domain/errors/invalid-position.error.js';
import { LimitExceededError } from '../../domain/errors/limit-exceeded.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { VersionConflictError } from '../../domain/errors/version-conflict.error.js';
import { WipLimitExceededError } from '../../domain/errors/wip-limit-exceeded.error.js';

/** Fixed error texts: an exception message may carry user input, so it never reaches a client. */
const ERROR_MESSAGES: Readonly<Record<RealtimeErrorCode, string>> = {
  unauthorized: 'Сессия истекла, войдите снова',
  forbidden: 'Недостаточно прав',
  invalid_payload: 'Запрос не прошёл проверку',
  room_unavailable: 'Комната недоступна',
  not_found: 'Объект не найден',
  conflict: 'Данные изменились, обновите доску и повторите',
  rate_limited: 'Слишком много запросов',
};

type ErrorClass = abstract new (...args: never[]) => Error;

const DOMAIN_ERROR_CODES: readonly (readonly [ErrorClass, RealtimeErrorCode])[] = [
  [ForbiddenError, 'forbidden'],
  [NotFoundError, 'not_found'],
  [VersionConflictError, 'conflict'],
  [WipLimitExceededError, 'conflict'],
  [ColumnNotEmptyError, 'conflict'],
  [LimitExceededError, 'conflict'],
  [InvalidPositionError, 'invalid_payload'],
];

/**
 * Code for unexpected failures, for which the contract has none: `conflict` makes the client roll
 * back its optimistic change and reread the board.
 */
const UNEXPECTED_ERROR_CODE: RealtimeErrorCode = 'conflict';

const logger = new Logger('RealtimeIntents');

export function okAck(data?: unknown): IntentAck {
  return data === undefined ? { ok: true } : { ok: true, data };
}

export function failAck(code: RealtimeErrorCode): IntentAck {
  return { ok: false, error: { code, message: ERROR_MESSAGES[code] } };
}

/**
 * Maps a typed domain error to its code; anything else is logged by class only and answered
 * generically.
 */
export function ackFromError(error: unknown, intent: string): IntentAck {
  const known = DOMAIN_ERROR_CODES.find(([errorClass]) => error instanceof errorClass);
  if (known !== undefined) return failAck(known[1]);
  logger.error({
    event: 'realtime_intent_failed',
    intent,
    errorClass: error instanceof Error ? error.constructor.name : typeof error,
  });
  return failAck(UNEXPECTED_ERROR_CODE);
}
