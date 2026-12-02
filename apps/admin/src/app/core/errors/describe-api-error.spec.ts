import { HttpErrorResponse } from '@angular/common/http';
import { describeApiError } from './describe-api-error';

const failure = (status: number, body: unknown) =>
  new HttpErrorResponse({ status, statusText: 'Error', error: body });
const coded = (code: string, details?: unknown) => ({
  error: { code, message: 'внутренний текст', ...(details === undefined ? {} : { details }) },
});

describe('describeApiError', () => {
  it('LAST_OWNER_REQUIRED', () => {
    expect(describeApiError(failure(409, coded('LAST_OWNER_REQUIRED')))).toBe(
      'В организации должен остаться хотя бы один владелец',
    );
  });

  it('CI_REPOSITORY_NOT_ALLOWED: владелец вне списка разрешённых', () => {
    expect(describeApiError(failure(422, coded('CI_REPOSITORY_NOT_ALLOWED')))).toBe(
      'Репозитории этого владельца подключать нельзя: его нет в списке разрешённых на сервере',
    );
  });

  it('PLAN_LIMIT_EXCEEDED по местам и по доскам', () => {
    const seats = coded('PLAN_LIMIT_EXCEEDED', { resource: 'seats', limit: 5, plan: 'free' });
    const boards = coded('PLAN_LIMIT_EXCEEDED', { resource: 'boards', limit: 3, plan: 'free' });

    expect(describeApiError(failure(409, seats))).toContain('лимит мест');
    expect(describeApiError(failure(409, boards))).toContain('лимит досок');
  });

  it('PLAN_LIMIT_EXCEEDED без деталей — сообщение про места, не пустая строка', () => {
    expect(describeApiError(failure(409, coded('PLAN_LIMIT_EXCEEDED')))).toContain('лимит');
  });

  it('текст исключения из тела ответа пользователю не показывается', () => {
    const message = describeApiError(failure(409, coded('ROLE_NAME_TAKEN')));

    expect(message).toBe('Роль с таким названием уже есть');
    expect(message).not.toContain('внутренний текст');
  });

  it.each([
    [403, 'Недостаточно прав для этого действия'],
    [429, 'Слишком много запросов. Подождите минуту'],
    [500, 'Сервер недоступен. Повторите попытку позже'],
    [0, 'Сервер недоступен. Повторите попытку позже'],
    [418, 'Не удалось выполнить действие. Повторите попытку'],
  ])('статус %i без кода в теле', (status, expected) => {
    expect(describeApiError(failure(status, null))).toBe(expected);
  });

  it('не HTTP-ошибка — общий текст', () => {
    expect(describeApiError(new Error('boom'))).toBe(
      'Не удалось выполнить действие. Повторите попытку',
    );
  });
});
