import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
  type LoggerService,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ApiErrorCode } from '@omniboard/contracts';
import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import { ConsentRequiredError } from '../../domain/errors/consent-required.error.js';
import { ChannelNameTakenError } from '../../domain/errors/channel-name-taken.error.js';
import { ColumnNotEmptyError } from '../../domain/errors/column-not-empty.error.js';
import { EmailTakenError } from '../../domain/errors/email-taken.error.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { InvalidChatPayloadError } from '../../domain/errors/invalid-chat-payload.error.js';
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
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../../domain/identity/password-policy.js';
import { VersionConflictError } from '../../domain/errors/version-conflict.error.js';
import { WipLimitExceededError } from '../../domain/errors/wip-limit-exceeded.error.js';
import { ValidationFailedException } from './validation-failed.exception.js';

export const CORRELATION_ID_HEADER = 'X-Correlation-Id';
export const RETRY_AFTER_HEADER = 'Retry-After';

/**
 * Error codes of the auth endpoints; `ApiErrorCode` in `@omniboard/contracts` does not include
 * them.
 */
export type AuthErrorCode =
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_TAKEN'
  | 'INVALID_SESSION'
  | 'REFRESH_REUSE_DETECTED'
  | 'FORBIDDEN'
  | 'RATE_LIMITED'
  | 'SERVICE_UNAVAILABLE';

/** Error codes of the chat API, kept outside `ApiErrorCode`. */
export type ChatErrorCode = 'CHANNEL_NAME_TAKEN';

export interface ErrorResponse {
  readonly status: number;
  readonly code: ApiErrorCode | AuthErrorCode | ChatErrorCode;
  readonly message: string;
  /** Seconds for the `Retry-After` header; set for 429 only. */
  readonly retryAfterSeconds?: number;
}

interface ErrorBody {
  readonly error: { readonly code: ErrorResponse['code']; readonly message: string };
}

type ErrorClass = abstract new (...args: never[]) => Error;

/** Also shown by the registration form when the consent box is not ticked. */
export const CONSENT_REQUIRED_MESSAGE = 'Нужно согласие на обработку персональных данных';

const NOT_FOUND_RESPONSE: ErrorResponse = {
  status: HttpStatus.NOT_FOUND,
  code: 'NOT_FOUND',
  message: 'Объект не найден',
};

const DOMAIN_ERROR_RESPONSES: readonly (readonly [ErrorClass, ErrorResponse])[] = [
  [NotFoundError, NOT_FOUND_RESPONSE],
  [
    WipLimitExceededError,
    {
      status: HttpStatus.CONFLICT,
      code: 'WIP_LIMIT_EXCEEDED',
      message: 'Достигнут лимит карточек в работе в этой колонке',
    },
  ],
  [
    VersionConflictError,
    {
      status: HttpStatus.CONFLICT,
      code: 'VERSION_CONFLICT',
      message: 'Карточка уже изменена, обновите данные и повторите',
    },
  ],
  [
    ColumnNotEmptyError,
    {
      status: HttpStatus.CONFLICT,
      code: 'COLUMN_NOT_EMPTY',
      message: 'В колонке есть карточки, её нельзя удалить',
    },
  ],
  [
    LimitExceededError,
    {
      status: HttpStatus.CONFLICT,
      code: 'LIMIT_EXCEEDED',
      message: 'Достигнут предельный размер доски',
    },
  ],
  [
    InvalidPositionError,
    {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      code: 'INVALID_POSITION',
      message: 'Недопустимая позиция',
    },
  ],
  [
    InvalidNameError,
    {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      code: 'VALIDATION_FAILED',
      message: 'Недопустимое название',
    },
  ],
  [
    InvalidWipLimitError,
    {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      code: 'VALIDATION_FAILED',
      message: 'Недопустимый лимит карточек в работе',
    },
  ],
  [
    InvalidEmailError,
    {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      code: 'VALIDATION_FAILED',
      message: 'Недопустимый email',
    },
  ],
  [
    InvalidPasswordError,
    {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      code: 'VALIDATION_FAILED',
      message: `Пароль должен быть длиной от ${String(PASSWORD_MIN_LENGTH)} до ${String(PASSWORD_MAX_LENGTH)} символов`,
    },
  ],
  [
    InvalidChatPayloadError,
    {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      code: 'VALIDATION_FAILED',
      message: 'Запрос не может быть применён к этому каналу',
    },
  ],
  [
    ChannelNameTakenError,
    {
      status: HttpStatus.CONFLICT,
      code: 'CHANNEL_NAME_TAKEN',
      message: 'Канал с таким названием уже есть в проекте',
    },
  ],
  [
    ConsentRequiredError,
    {
      status: HttpStatus.BAD_REQUEST,
      code: 'VALIDATION_FAILED',
      message: CONSENT_REQUIRED_MESSAGE,
    },
  ],
  [
    InvalidCredentialsError,
    {
      status: HttpStatus.UNAUTHORIZED,
      code: 'INVALID_CREDENTIALS',
      message: 'Неверный email или пароль',
    },
  ],
  [
    EmailTakenError,
    {
      status: HttpStatus.CONFLICT,
      code: 'EMAIL_TAKEN',
      message: 'Пользователь с таким email уже зарегистрирован',
    },
  ],
  [
    InvalidSessionError,
    {
      status: HttpStatus.UNAUTHORIZED,
      code: 'INVALID_SESSION',
      message: 'Сессия недействительна, войдите снова',
    },
  ],
  [
    RefreshReuseDetectedError,
    {
      status: HttpStatus.UNAUTHORIZED,
      code: 'REFRESH_REUSE_DETECTED',
      message: 'Сессия завершена, войдите снова',
    },
  ],
  [
    ForbiddenError,
    {
      status: HttpStatus.FORBIDDEN,
      code: 'FORBIDDEN',
      message: 'Недостаточно прав',
    },
  ],
];

const RATE_LIMITED_RESPONSE: ErrorResponse = {
  status: HttpStatus.TOO_MANY_REQUESTS,
  code: 'RATE_LIMITED',
  message: 'Слишком много попыток, повторите позже',
};

const SERVICE_UNAVAILABLE_RESPONSE: ErrorResponse = {
  status: HttpStatus.SERVICE_UNAVAILABLE,
  code: 'SERVICE_UNAVAILABLE',
  message: 'Сервис временно недоступен, повторите позже',
};

const HTTP_STATUS_RESPONSES: Readonly<Record<number, ErrorResponse>> = {
  [HttpStatus.BAD_REQUEST]: {
    status: HttpStatus.BAD_REQUEST,
    code: 'VALIDATION_FAILED',
    message: 'Запрос не прошёл проверку',
  },
  [HttpStatus.NOT_FOUND]: NOT_FOUND_RESPONSE,
  [HttpStatus.PAYLOAD_TOO_LARGE]: {
    status: HttpStatus.PAYLOAD_TOO_LARGE,
    code: 'PAYLOAD_TOO_LARGE',
    message: 'Тело запроса слишком большое',
  },
};

const FIRST_CLIENT_ERROR_STATUS = 400;
const FIRST_SERVER_ERROR_STATUS = 500;
const UNMAPPED_CLIENT_ERROR_MESSAGE = 'Запрос не может быть обработан';
const INTERNAL_RESPONSE: ErrorResponse = {
  status: HttpStatus.INTERNAL_SERVER_ERROR,
  code: 'INTERNAL',
  message: 'Внутренняя ошибка сервера',
};

function middlewareClientStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  if (!('status' in error) || !('expose' in error)) return undefined;
  const { status, expose } = error;
  const isClientError =
    typeof status === 'number' &&
    status >= FIRST_CLIENT_ERROR_STATUS &&
    status < FIRST_SERVER_ERROR_STATUS;
  return isClientError && expose === true ? status : undefined;
}

function clientErrorResponse(status: number): ErrorResponse {
  return (
    HTTP_STATUS_RESPONSES[status] ?? {
      status,
      code: 'VALIDATION_FAILED',
      message: UNMAPPED_CLIENT_ERROR_MESSAGE,
    }
  );
}

function validationFailedResponse(exception: ValidationFailedException): ErrorResponse {
  return {
    status: HttpStatus.BAD_REQUEST,
    code: 'VALIDATION_FAILED',
    message: `Запрос не прошёл проверку, поля: ${exception.fields.join(', ')}`,
  };
}

/**
 * Maps a typed domain error or a rate limit guard 503 to a response; returns `undefined` for any
 * other error.
 */
export function mapKnownError(error: unknown): ErrorResponse | undefined {
  if (error instanceof RateLimitedError) {
    return { ...RATE_LIMITED_RESPONSE, retryAfterSeconds: error.retryAfterSeconds };
  }
  if (error instanceof ServiceUnavailableException) return SERVICE_UNAVAILABLE_RESPONSE;
  return DOMAIN_ERROR_RESPONSES.find(([errorClass]) => error instanceof errorClass)?.[1];
}

/** Translates domain errors, Nest HTTP exceptions and middleware errors into one error body. */
@Catch()
export class DomainErrorFilter implements ExceptionFilter {
  constructor(private readonly logger: Pick<LoggerService, 'error'> = new Logger('HttpErrors')) {}

  catch(error: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) return;
    const correlationId = randomUUID();
    const mapped = this.mapError(error, correlationId);
    const body: ErrorBody = { error: { code: mapped.code, message: mapped.message } };
    response.setHeader(CORRELATION_ID_HEADER, correlationId);
    if (mapped.retryAfterSeconds !== undefined) {
      response.setHeader(RETRY_AFTER_HEADER, String(mapped.retryAfterSeconds));
    }
    response.status(mapped.status).json(body);
  }

  private mapError(error: unknown, correlationId: string): ErrorResponse {
    if (error instanceof ValidationFailedException) return validationFailedResponse(error);
    const knownResponse = mapKnownError(error);
    if (knownResponse !== undefined) return knownResponse;
    const clientStatus =
      error instanceof HttpException ? error.getStatus() : middlewareClientStatus(error);
    if (clientStatus !== undefined && clientStatus < FIRST_SERVER_ERROR_STATUS) {
      return clientErrorResponse(clientStatus);
    }
    this.logger.error({
      event: 'unhandled_error',
      errorClass: error instanceof Error ? error.constructor.name : typeof error,
      correlationId,
    });
    return INTERNAL_RESPONSE;
  }
}
