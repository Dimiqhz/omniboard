import type { OperationRejectionCode, SnapshotFailure } from './canvas-sync.slice';

const OPERATION_MESSAGES: Readonly<Record<OperationRejectionCode, string>> = {
  unauthorized: 'Сессия истекла. Обновите страницу.',
  forbidden: 'У вас нет прав менять эту схему.',
  invalid_payload: 'Сервер не принял изменение.',
  room_unavailable: 'Схема недоступна.',
  not_found: 'Узел или связь уже удалены другим участником.',
  conflict: 'Изменение конфликтует с правкой другого участника.',
  limit_exceeded: 'Схема достигла допустимого размера.',
  rate_limited: 'Слишком много правок подряд. Подождите немного.',
  connection_lost: 'Нет соединения с сервером: изменение не сохранено.',
};

const SNAPSHOT_MESSAGES: Readonly<Record<SnapshotFailure, string>> = {
  forbidden: 'Схема не найдена или у вас нет к ней доступа.',
  not_found: 'Схема не найдена или у вас нет к ней доступа.',
  unavailable: 'Не удалось загрузить схему. Повторяем попытку.',
};

/**
 * Human-readable text for an operation rejection code; server messages are never shown in the UI.
 */
export function describeOperationRejection(code: OperationRejectionCode): string {
  return OPERATION_MESSAGES[code];
}

export function describeSnapshotFailure(failure: SnapshotFailure): string {
  return SNAPSHOT_MESSAGES[failure];
}
