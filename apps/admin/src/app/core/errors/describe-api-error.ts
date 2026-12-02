import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorBodySchema, type ApiErrorCode } from '@omniboard/contracts';

const STATUS_FORBIDDEN = 403;
const STATUS_TOO_MANY_REQUESTS = 429;
const STATUS_SERVER_ERROR = 500;

const MESSAGES_BY_CODE: Readonly<Partial<Record<ApiErrorCode, string>>> = {
  LAST_OWNER_REQUIRED: 'В организации должен остаться хотя бы один владелец',
  ROLE_NAME_TAKEN: 'Роль с таким названием уже есть',
  PROJECT_KEY_TAKEN: 'Проект с таким ключом уже есть',
  ROLE_IN_USE: 'Роль назначена участникам: сначала смените им роль',
  PERMISSION_DEPENDENCY: 'Изменение, создание и удаление требуют просмотра того же раздела',
  ALREADY_MEMBER: 'Этот пользователь уже состоит в организации',
  CI_REPOSITORY_NOT_ALLOWED:
    'Репозитории этого владельца подключать нельзя: его нет в списке разрешённых на сервере',
  VALIDATION_FAILED: 'Проверьте введённые данные',
  NOT_FOUND: 'Запись не найдена: возможно, её уже удалили',
};

const PLAN_LIMIT_MESSAGES = {
  seats: 'Достигнут лимит мест тарифа. Перейдите на тариф побольше в разделе «Биллинг»',
  boards: 'Достигнут лимит досок тарифа. Перейдите на тариф побольше в разделе «Биллинг»',
} as const;

const FALLBACK_MESSAGE = 'Не удалось выполнить действие. Повторите попытку';

/**
 * Human-readable text of an API error, chosen by the code in the response body, otherwise by the
 * status. Exception bodies are never shown.
 */
export function describeApiError(error: unknown): string {
  if (!(error instanceof HttpErrorResponse)) return FALLBACK_MESSAGE;
  const body = apiErrorBodySchema.safeParse(error.error);
  if (body.success) {
    const { code, details } = body.data.error;
    if (code === 'PLAN_LIMIT_EXCEEDED') {
      const resource = details !== undefined && 'resource' in details ? details.resource : 'seats';
      return PLAN_LIMIT_MESSAGES[resource];
    }
    const message = MESSAGES_BY_CODE[code];
    if (message !== undefined) return message;
  }
  if (error.status === STATUS_FORBIDDEN) return 'Недостаточно прав для этого действия';
  if (error.status === STATUS_TOO_MANY_REQUESTS) return 'Слишком много запросов. Подождите минуту';
  if (error.status >= STATUS_SERVER_ERROR || error.status === 0) {
    return 'Сервер недоступен. Повторите попытку позже';
  }
  return FALLBACK_MESSAGE;
}
