import {
  API_ORIGIN,
  CLIENT_HREF,
  SESSION,
  createTestEnvironment,
  jsonResponse,
} from '../test/auth-fixtures';
import { SessionRequestError } from './session-request';
import { redirectToLogin, refreshSession, SESSION_REQUEST_TIMEOUT_MS } from './session-bootstrap';

describe('refreshSession', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('отправляет POST /auth/refresh с credentials: include', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, SESSION));
    const { environment } = createTestEnvironment(fetchFn);

    const outcome = await refreshSession(environment);

    expect(outcome).toEqual({ kind: 'authenticated', session: SESSION });
    expect(fetchFn).toHaveBeenCalledWith(
      `${API_ORIGIN}/auth/refresh`,
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    );
  });

  it('одновременные вызовы делят один запрос: refresh ротирует cookie', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, SESSION));
    const { environment } = createTestEnvironment(fetchFn);

    const [first, second] = await Promise.all([
      refreshSession(environment),
      refreshSession(environment),
    ]);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(second).toBe(first);
  });

  it('после завершения следующий вызов отправляет новый запрос', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockImplementation(() => Promise.resolve(jsonResponse(200, SESSION)));
    const { environment } = createTestEnvironment(fetchFn);

    await refreshSession(environment);
    await refreshSession(environment);

    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it('401 — штатный исход «не вошёл», а не ошибка', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(401, {}));
    const { environment } = createTestEnvironment(fetchFn);

    await expect(refreshSession(environment)).resolves.toEqual({ kind: 'unauthenticated' });
  });

  it('по таймауту отменяет запрос и сообщает о сбое', async () => {
    vi.useFakeTimers();
    const fetchFn = vi.fn<typeof fetch>().mockImplementation(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    );
    const { environment } = createTestEnvironment(fetchFn);

    const outcome = refreshSession(environment);
    const assertion = expect(outcome).rejects.toBeInstanceOf(SessionRequestError);
    await vi.advanceTimersByTimeAsync(SESSION_REQUEST_TIMEOUT_MS);

    await assertion;
  });
});

describe('redirectToLogin', () => {
  it('ведёт на вход API с redirect на текущий адрес', () => {
    const { environment, redirect } = createTestEnvironment(vi.fn<typeof fetch>());

    redirectToLogin(environment);

    expect(redirect).toHaveBeenCalledExactlyOnceWith(
      `${API_ORIGIN}/auth/login?redirect=${encodeURIComponent(CLIENT_HREF)}`,
    );
  });
});
