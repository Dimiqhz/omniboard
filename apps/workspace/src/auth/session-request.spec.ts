import { SessionRequestError, requestSession } from './session-request';

const API_ORIGIN = 'https://api.omniboard.devstand24.ru';

const session = {
  accessToken: 'access-token-value',
  expiresInSeconds: 900,
  user: {
    id: '0b5d2f7e-3c1a-4f55-9a52-6c2f3b6f9a10',
    email: 'anna.sokolova@example.com',
    displayName: 'Анна Соколова',
  },
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('requestSession', () => {
  it('отправляет POST /auth/refresh с cookie и возвращает разобранную сессию', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, session));
    const signal = new AbortController().signal;

    const outcome = await requestSession(fetchFn, API_ORIGIN, signal);

    expect(outcome).toEqual({ kind: 'authenticated', session });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(fetchFn).toHaveBeenCalledWith(
      `${API_ORIGIN}/auth/refresh`,
      expect.objectContaining({ method: 'POST', credentials: 'include', signal }),
    );
  });

  it('401 — штатный исход «не вошёл», а не ошибка', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(401, { code: 'x' }));

    await expect(
      requestSession(fetchFn, API_ORIGIN, new AbortController().signal),
    ).resolves.toEqual({ kind: 'unauthenticated' });
  });

  it.each([403, 429, 500, 503])('статус %i — SessionRequestError', async (status) => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(status, {}));

    await expect(
      requestSession(fetchFn, API_ORIGIN, new AbortController().signal),
    ).rejects.toBeInstanceOf(SessionRequestError);
  });

  it('сетевой сбой — SessionRequestError с причиной', async () => {
    const networkFailure = new TypeError('Failed to fetch');
    const fetchFn = vi.fn<typeof fetch>().mockRejectedValue(networkFailure);

    await expect(
      requestSession(fetchFn, API_ORIGIN, new AbortController().signal),
    ).rejects.toMatchObject({ name: 'SessionRequestError', cause: networkFailure });
  });

  it.each([
    ['пустой accessToken', { ...session, accessToken: '' }],
    ['лишнее поле refreshToken', { ...session, refreshToken: 'x' }],
    ['не объект', 'ok'],
    ['нет пользователя', { accessToken: 'a', expiresInSeconds: 900 }],
  ])('ответ 200 не по контракту (%s) — SessionRequestError', async (_name, body) => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(200, body));

    await expect(
      requestSession(fetchFn, API_ORIGIN, new AbortController().signal),
    ).rejects.toBeInstanceOf(SessionRequestError);
  });

  it('ответ 200 не JSON — SessionRequestError', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('<html>', { status: 200 }));

    await expect(
      requestSession(fetchFn, API_ORIGIN, new AbortController().signal),
    ).rejects.toBeInstanceOf(SessionRequestError);
  });
});
