import type { RealtimeErrorCode } from '@omniboard/contracts';

export const OFFLINE_MESSAGE = 'Нет соединения с сервером.';
export const NO_ANSWER_MESSAGE = 'Сервер не ответил вовремя.';
export const MALFORMED_ANSWER_MESSAGE = 'Сервер ответил в неизвестном формате.';

const MESSAGES: Readonly<Record<RealtimeErrorCode, string>> = {
  unauthorized: 'Сессия истекла. Обновите страницу.',
  forbidden: 'Нет прав писать в этот канал.',
  invalid_payload: 'Сервер не принял сообщение.',
  room_unavailable: 'Канал недоступен.',
  not_found: 'Канал не найден.',
  conflict: 'Сообщение конфликтует с уже сохранённым.',
  limit_exceeded: 'Сообщение превышает допустимый размер.',
  rate_limited: 'Слишком часто. Подождите немного и повторите.',
};

/**
 * Returns the user-facing text for a server rejection code; server texts are never shown in the UI.
 */
export function describeSendFailure(code: RealtimeErrorCode): string {
  return MESSAGES[code];
}
