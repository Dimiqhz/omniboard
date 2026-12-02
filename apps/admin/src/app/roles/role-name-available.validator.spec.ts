import { FormControl } from '@angular/forms';
import { Subject, of, throwError, type Observable } from 'rxjs';
import {
  ROLE_NAME_CHECK_DEBOUNCE_MS,
  roleNameAvailableValidator,
  type RoleNameAvailabilityCheck,
} from './role-name-available.validator';

type IsAvailable = RoleNameAvailabilityCheck['isAvailable'];

describe('roleNameAvailableValidator', () => {
  const isAvailable = vi.fn<IsAvailable>();
  let editedRoleId: string | undefined;

  function controlFor(initial = ''): FormControl<string> {
    return new FormControl(initial, {
      nonNullable: true,
      asyncValidators: [
        roleNameAvailableValidator({ isAvailable, editedRoleId: () => editedRoleId }),
      ],
    });
  }

  beforeEach(() => {
    vi.useFakeTimers();
    isAvailable.mockReset();
    editedRoleId = undefined;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('пустое имя не проверяется на сервере', async () => {
    const control = controlFor();

    control.setValue('   ');
    await vi.advanceTimersByTimeAsync(ROLE_NAME_CHECK_DEBOUNCE_MS);

    expect(isAvailable).not.toHaveBeenCalled();
    expect(control.valid).toBe(true);
  });

  it('до паузы запроса нет, статус PENDING; после паузы — один запрос', async () => {
    isAvailable.mockReturnValue(of(true));
    const control = controlFor();

    control.setValue('Тимлид');
    await vi.advanceTimersByTimeAsync(ROLE_NAME_CHECK_DEBOUNCE_MS - 1);
    expect(isAvailable).not.toHaveBeenCalled();
    expect(control.status).toBe('PENDING');

    await vi.advanceTimersByTimeAsync(1);

    expect(isAvailable).toHaveBeenCalledTimes(1);
    expect(isAvailable).toHaveBeenCalledWith('Тимлид', undefined);
    expect(control.status).toBe('VALID');
  });

  it('быстрый ввод даёт один запрос с последним значением', async () => {
    isAvailable.mockReturnValue(of(true));
    const control = controlFor();

    control.setValue('Т');
    await vi.advanceTimersByTimeAsync(100);
    control.setValue('Ти');
    await vi.advanceTimersByTimeAsync(100);
    control.setValue('Тимлид');
    await vi.advanceTimersByTimeAsync(ROLE_NAME_CHECK_DEBOUNCE_MS);

    expect(isAvailable).toHaveBeenCalledTimes(1);
    expect(isAvailable).toHaveBeenCalledWith('Тимлид', undefined);
  });

  it('имя занято — ошибка roleNameTaken', async () => {
    isAvailable.mockReturnValue(of(false));
    const control = controlFor();

    control.setValue('Тимлид');
    await vi.advanceTimersByTimeAsync(ROLE_NAME_CHECK_DEBOUNCE_MS);

    expect(control.errors).toEqual({ roleNameTaken: true });
  });

  it('при правке роли её id передаётся, чтобы её собственное имя не считалось занятым', async () => {
    isAvailable.mockReturnValue(of(true));
    editedRoleId = '8f0d2a14-6c3b-4e57-9a21-5b7c8d9e0f13';
    const control = controlFor();

    control.setValue('Тимлид');
    await vi.advanceTimersByTimeAsync(ROLE_NAME_CHECK_DEBOUNCE_MS);

    expect(isAvailable).toHaveBeenCalledWith('Тимлид', editedRoleId);
  });

  it('новое значение отписывается от незавершённого запроса: старый ответ игнорируется', async () => {
    const pending = new Subject<boolean>();
    isAvailable.mockReturnValueOnce(pending).mockReturnValueOnce(of(true));
    const control = controlFor();

    control.setValue('Старое');
    await vi.advanceTimersByTimeAsync(ROLE_NAME_CHECK_DEBOUNCE_MS);
    control.setValue('Новое');
    await vi.advanceTimersByTimeAsync(ROLE_NAME_CHECK_DEBOUNCE_MS);
    pending.next(false);

    expect(pending.observed).toBe(false);
    expect(control.errors).toBeNull();
  });

  it('сбой проверки не блокирует форму: имя проверит сервер при сохранении', async () => {
    isAvailable.mockImplementation((): Observable<boolean> => throwError(() => new Error('сеть')));
    const control = controlFor();

    control.setValue('Тимлид');
    await vi.advanceTimersByTimeAsync(ROLE_NAME_CHECK_DEBOUNCE_MS);

    expect(control.valid).toBe(true);
  });
});
