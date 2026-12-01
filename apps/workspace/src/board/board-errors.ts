import { apiErrorBodySchema, type ApiErrorCode } from '@omniboard/contracts';

const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;

export type CardAction = 'move' | 'create' | 'update';

const ACTION_TEXT: Readonly<Record<CardAction, string>> = {
  move: 'Не удалось переместить карточку',
  create: 'Не удалось создать карточку',
  update: 'Не удалось сохранить карточку',
};

const CODE_TEXT: Readonly<Partial<Record<ApiErrorCode, string>>> = {
  WIP_LIMIT_EXCEEDED: 'в колонке достигнут лимит',
  VERSION_CONFLICT: 'карточку уже изменили, данные обновлены',
  INVALID_POSITION: 'выбранное место уже занято, данные обновлены',
  VALIDATION_FAILED: 'сервер отклонил значения',
  NOT_FOUND: 'карточки или колонки больше нет',
};

function readErrorCode(error: unknown): ApiErrorCode | null {
  if (typeof error !== 'object' || error === null || !('data' in error)) return null;
  const parsed = apiErrorBodySchema.safeParse(error.data);
  return parsed.success ? parsed.data.error.code : null;
}

function readStatus(error: unknown): unknown {
  return typeof error === 'object' && error !== null && 'status' in error ? error.status : null;
}

/**
 * Human-readable failure text, chosen by API error code, then status (403, 409, 422), then network
 * or timeout.
 */
export function describeCardError(error: unknown, action: CardAction): string {
  const prefix = ACTION_TEXT[action];
  const code = readErrorCode(error);
  const codeText = code === null ? undefined : CODE_TEXT[code];
  if (codeText !== undefined) return `${prefix}: ${codeText}.`;
  const status = readStatus(error);
  if (status === HTTP_FORBIDDEN) return `${prefix}: нет прав на изменение этой доски.`;
  if (status === HTTP_CONFLICT) return `${prefix}: данные изменились, попробуйте ещё раз.`;
  if (status === HTTP_UNPROCESSABLE) return `${prefix}: сервер не принял значения.`;
  if (status === 'TIMEOUT_ERROR') return `${prefix}: сервер не ответил вовремя.`;
  return `${prefix}: нет связи с сервером.`;
}
