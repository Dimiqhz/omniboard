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
import type { ApiErrorCode, PlanDowngradeDetails, PlanLimitDetails } from '@omniboard/contracts';
import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import { ConsentRequiredError } from '../../domain/errors/consent-required.error.js';
import { ChannelNameTakenError } from '../../domain/errors/channel-name-taken.error.js';
import { DEMO_PLAN_CATALOG } from '../../domain/billing/plan-catalog.js';
import { AnalyticsRangeTooLargeError } from '../../domain/errors/analytics-range-too-large.error.js';
import { AlreadyMemberError } from '../../domain/errors/already-member.error.js';
import { CiRepositoryNotAllowedError } from '../../domain/errors/ci-repository-not-allowed.error.js';
import { CiProviderUnavailableError } from '../../domain/errors/ci-provider-unavailable.error.js';
import { ColumnNotEmptyError } from '../../domain/errors/column-not-empty.error.js';
import { EmailTakenError } from '../../domain/errors/email-taken.error.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { InvalidChatPayloadError } from '../../domain/errors/invalid-chat-payload.error.js';
import { InvalidCredentialsError } from '../../domain/errors/invalid-credentials.error.js';
import { InvalidCanvasOperationError } from '../../domain/errors/invalid-canvas-operation.error.js';
import { InvalidEmailError } from '../../domain/errors/invalid-email.error.js';
import { InvalidNameError } from '../../domain/errors/invalid-name.error.js';
import { InvalidProjectKeyError } from '../../domain/errors/invalid-project-key.error.js';
import { OrganizationRequiredError } from '../../domain/errors/organization-required.error.js';
import { ProjectKeyTakenError } from '../../domain/errors/project-key-taken.error.js';
import { InvalidPlanChangeError } from '../../domain/errors/invalid-plan-change.error.js';
import { InvalidPasswordError } from '../../domain/errors/invalid-password.error.js';
import { InvalidPositionError } from '../../domain/errors/invalid-position.error.js';
import { InvalidRoleAssignmentError } from '../../domain/errors/invalid-role-assignment.error.js';
import { InvalidSessionError } from '../../domain/errors/invalid-session.error.js';
import { InvalidWipLimitError } from '../../domain/errors/invalid-wip-limit.error.js';
import { InvitationInvalidError } from '../../domain/errors/invitation-invalid.error.js';
import { LastOwnerRequiredError } from '../../domain/errors/last-owner-required.error.js';
import { LimitExceededError } from '../../domain/errors/limit-exceeded.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { PlanDowngradeBlockedError } from '../../domain/errors/plan-downgrade-blocked.error.js';
import { PlanLimitExceededError } from '../../domain/errors/plan-limit-exceeded.error.js';
import { RateLimitedError } from '../../domain/errors/rate-limited.error.js';
import { PermissionDependencyError } from '../../domain/errors/permission-dependency.error.js';
import { RefreshReuseDetectedError } from '../../domain/errors/refresh-reuse-detected.error.js';
import { RoleInUseError } from '../../domain/errors/role-in-use.error.js';
import { RoleNameTakenError } from '../../domain/errors/role-name-taken.error.js';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../../domain/identity/password-policy.js';
import { VersionConflictError } from '../../domain/errors/version-conflict.error.js';
import { WebhookSignatureInvalidError } from '../../domain/errors/webhook-signature-invalid.error.js';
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
  /**
   * Machine-readable part of a plan refusal: server-side numbers and plan keys, never user input.
   */
  readonly details?: PlanLimitDetails | PlanDowngradeDetails;
}

interface ErrorBody {
  readonly error: {
    readonly code: ErrorResponse['code'];
    readonly message: string;
    readonly details?: ErrorResponse['details'];
  };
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
      message: 'Достигнут предельный размер',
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
    InvalidProjectKeyError,
    {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      code: 'VALIDATION_FAILED',
      message: 'Недопустимый ключ проекта',
    },
  ],
  [
    OrganizationRequiredError,
    {
      status: HttpStatus.BAD_REQUEST,
      code: 'VALIDATION_FAILED',
      message: 'Укажите организацию',
    },
  ],
  [
    ProjectKeyTakenError,
    {
      status: HttpStatus.CONFLICT,
      code: 'PROJECT_KEY_TAKEN',
      message: 'Проект с таким ключом уже есть',
    },
  ],
  [
    InvalidCanvasOperationError,
    {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      code: 'VALIDATION_FAILED',
      message: 'Недопустимая операция над схемой',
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
  [
    LastOwnerRequiredError,
    {
      status: HttpStatus.CONFLICT,
      code: 'LAST_OWNER_REQUIRED',
      message: 'В организации должен остаться хотя бы один владелец',
    },
  ],
  [
    RoleNameTakenError,
    {
      status: HttpStatus.CONFLICT,
      code: 'ROLE_NAME_TAKEN',
      message: 'Роль с таким названием уже есть',
    },
  ],
  [
    RoleInUseError,
    {
      status: HttpStatus.CONFLICT,
      code: 'ROLE_IN_USE',
      message: 'Роль назначена участникам или приглашениям, сначала снимите её',
    },
  ],
  [
    AlreadyMemberError,
    {
      status: HttpStatus.CONFLICT,
      code: 'ALREADY_MEMBER',
      message: 'Пользователь уже состоит в организации',
    },
  ],
  [
    PermissionDependencyError,
    {
      status: HttpStatus.BAD_REQUEST,
      code: 'PERMISSION_DEPENDENCY',
      message: 'Создание, изменение и удаление в разделе требуют права на просмотр этого раздела',
    },
  ],
  [
    InvitationInvalidError,
    {
      status: HttpStatus.GONE,
      code: 'INVITATION_INVALID',
      message:
        'Приглашение недействительно: оно просрочено, уже использовано или выдано на другой email',
    },
  ],
  [
    InvalidRoleAssignmentError,
    {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      code: 'VALIDATION_FAILED',
      message: 'Пользовательскую роль можно назначить только участнику или наблюдателю',
    },
  ],
  [
    AnalyticsRangeTooLargeError,
    {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      code: 'ANALYTICS_RANGE_TOO_LARGE',
      message: 'За выбранный период слишком много событий: сократите период или выберите команду',
    },
  ],
  [
    CiProviderUnavailableError,
    {
      status: HttpStatus.BAD_GATEWAY,
      code: 'CI_PROVIDER_UNAVAILABLE',
      message: 'Провайдер CI сейчас недоступен, повторите позже',
    },
  ],
  [
    CiRepositoryNotAllowedError,
    {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      code: 'CI_REPOSITORY_NOT_ALLOWED',
      message: 'Репозиторий этого владельца подключить нельзя: его нет в списке разрешённых',
    },
  ],
  [
    WebhookSignatureInvalidError,
    {
      status: HttpStatus.UNAUTHORIZED,
      code: 'WEBHOOK_SIGNATURE_INVALID',
      message: 'Подпись вебхука недействительна',
    },
  ],
  [
    InvalidPlanChangeError,
    {
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      code: 'VALIDATION_FAILED',
      message: 'Тариф и число мест не изменились или число мест не подходит тарифу',
    },
  ],
];

const BILLING_SECTION = 'Смените тариф в разделе «Биллинг».';

/**
 * Russian noun forms in the genitive after a number, as in «не больше 3 досок» or «не больше 21
 * доски».
 */
const LIMIT_NOUNS: Readonly<Record<PlanLimitDetails['resource'], readonly [string, string]>> = {
  boards: ['доски', 'досок'],
  seats: ['места', 'мест'],
};

const REMOVE_NOUNS: Readonly<Record<PlanLimitDetails['resource'], string>> = {
  boards: 'досок',
  seats: 'мест',
};

const DECIMAL_BASE = 10;
const HUNDRED = 100;
const ELEVEN = 11;

function limitNoun(resource: PlanLimitDetails['resource'], count: number): string {
  const [singular, plural] = LIMIT_NOUNS[resource];
  const endsWithOne = count % DECIMAL_BASE === 1 && count % HUNDRED !== ELEVEN;
  return endsWithOne ? singular : plural;
}

function planLimitResponse(error: PlanLimitExceededError): ErrorResponse {
  const { resource, limit, plan } = error;
  const advice =
    resource === 'seats' ? 'Смените тариф или число мест в разделе «Биллинг».' : BILLING_SECTION;
  return {
    status: HttpStatus.CONFLICT,
    code: 'PLAN_LIMIT_EXCEEDED',
    message: `Тариф ${DEMO_PLAN_CATALOG[plan].name}: не больше ${String(limit)} ${limitNoun(resource, limit)}. ${advice}`,
    details: { resource, limit, plan },
  };
}

function planDowngradeResponse(error: PlanDowngradeBlockedError): ErrorResponse {
  const { plan, violations } = error;
  const parts = violations.map(
    ({ resource, limit, used }) =>
      `${REMOVE_NOUNS[resource]} — ${String(used - limit)} (сейчас ${String(used)}, лимит ${String(limit)})`,
  );
  return {
    status: HttpStatus.CONFLICT,
    code: 'PLAN_DOWNGRADE_BLOCKED',
    message: `Нельзя применить тариф ${DEMO_PLAN_CATALOG[plan].name}. Уберите: ${parts.join('; ')}. Архивируйте доски, удалите участников или отзовите приглашения.`,
    details: { plan, violations },
  };
}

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
  if (error instanceof PlanLimitExceededError) return planLimitResponse(error);
  if (error instanceof PlanDowngradeBlockedError) return planDowngradeResponse(error);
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
    const body: ErrorBody = {
      error: {
        code: mapped.code,
        message: mapped.message,
        ...(mapped.details === undefined ? {} : { details: mapped.details }),
      },
    };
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
