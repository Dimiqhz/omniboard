import {
  API_ORIGIN,
  SESSION,
  createFakeApi,
  createTestEnvironment,
  jsonResponse,
} from '../test/auth-fixtures';
import { api } from '../store/api';
import { createAppStore } from '../store/store';
import { selectAccessToken, sessionRefreshed } from './session-slice';

const pingApi = api.injectEndpoints({
  endpoints: (builder) => ({
    ping: builder.query<{ ok: boolean }, string>({ query: (id) => `/ping/${id}` }),
  }),
});

const REFRESHED = { ...SESSION, accessToken: 'access-token-two' };
const ok = () => jsonResponse(200, { ok: true });
const unauthorized = () => jsonResponse(401, {});

function createSignedInStore(responses: Parameters<typeof createFakeApi>[0]) {
  const fake = createFakeApi(responses);
  const { environment, redirect } = createTestEnvironment(fake.fetchFn);
  const store = createAppStore(environment);
  store.dispatch(sessionRefreshed(SESSION));
  return { store, redirect, ...fake };
}

describe('authorizedBaseQuery', () => {
  it('отправляет access-токен из памяти заголовком Authorization', async () => {
    const { store, requests } = createSignedInStore({ '/ping/a': [ok] });

    const result = await store.dispatch(pingApi.endpoints.ping.initiate('a'));

    expect(result.data).toEqual({ ok: true });
    expect(requests).toEqual([
      { method: 'GET', path: '/ping/a', authorization: `Bearer ${SESSION.accessToken}` },
    ]);
  });

  it('без сессии не отправляет Authorization', async () => {
    const fake = createFakeApi({ '/ping/a': [ok] });
    const store = createAppStore(createTestEnvironment(fake.fetchFn).environment);

    await store.dispatch(pingApi.endpoints.ping.initiate('a'));

    expect(fake.requests[0]?.authorization).toBeNull();
  });

  it('на 401 один раз обновляет сессию и повторяет запрос с новым токеном', async () => {
    const { store, requests } = createSignedInStore({
      '/ping/a': [unauthorized, ok],
      '/auth/refresh': [() => jsonResponse(200, REFRESHED)],
    });

    const result = await store.dispatch(pingApi.endpoints.ping.initiate('a'));

    expect(result.data).toEqual({ ok: true });
    expect(requests.map(({ path, authorization }) => [path, authorization])).toEqual([
      ['/ping/a', `Bearer ${SESSION.accessToken}`],
      ['/auth/refresh', null],
      ['/ping/a', `Bearer ${REFRESHED.accessToken}`],
    ]);
    expect(selectAccessToken(store.getState())).toBe(REFRESHED.accessToken);
  });

  it('одновременные 401 делят один refresh', async () => {
    const { store, requests } = createSignedInStore({
      '/ping/a': [unauthorized, ok],
      '/ping/b': [unauthorized, ok],
      '/auth/refresh': [() => jsonResponse(200, REFRESHED)],
    });

    const [first, second] = await Promise.all([
      store.dispatch(pingApi.endpoints.ping.initiate('a')),
      store.dispatch(pingApi.endpoints.ping.initiate('b')),
    ]);

    expect(first.data).toEqual({ ok: true });
    expect(second.data).toEqual({ ok: true });
    expect(requests.filter(({ path }) => path === '/auth/refresh')).toHaveLength(1);
  });

  it('повторный 401 после обновления возвращается как есть, без второго refresh', async () => {
    const { store, requests } = createSignedInStore({
      '/ping/a': [unauthorized, unauthorized],
      '/auth/refresh': [() => jsonResponse(200, REFRESHED)],
    });

    const result = await store.dispatch(pingApi.endpoints.ping.initiate('a'));

    expect(result.error).toMatchObject({ status: 401 });
    expect(requests.filter(({ path }) => path === '/auth/refresh')).toHaveLength(1);
    expect(requests.filter(({ path }) => path === '/ping/a')).toHaveLength(2);
  });

  it('если refresh вернул 401, завершает сессию и уводит на вход API', async () => {
    const { store, redirect } = createSignedInStore({
      '/ping/a': [unauthorized],
      '/auth/refresh': [unauthorized],
    });

    const result = await store.dispatch(pingApi.endpoints.ping.initiate('a'));

    expect(result.error).toMatchObject({ status: 401 });
    expect(store.getState().session).toEqual({ status: 'redirecting' });
    expect(redirect).toHaveBeenCalledTimes(1);
    expect(redirect).toHaveBeenCalledWith(
      expect.stringContaining(`${API_ORIGIN}/auth/login?redirect=`),
    );
  });

  it('при сбое самого refresh не трогает сессию и не уходит на вход', async () => {
    const { store, redirect } = createSignedInStore({
      '/ping/a': [unauthorized],
      '/auth/refresh': [() => jsonResponse(503, {})],
    });

    const result = await store.dispatch(pingApi.endpoints.ping.initiate('a'));

    expect(result.error).toMatchObject({ status: 401 });
    expect(selectAccessToken(store.getState())).toBe(SESSION.accessToken);
    expect(redirect).not.toHaveBeenCalled();
  });

  it('не обновляет сессию на ошибках, кроме 401', async () => {
    const { store, requests } = createSignedInStore({
      '/ping/a': [() => jsonResponse(500, {})],
    });

    const result = await store.dispatch(pingApi.endpoints.ping.initiate('a'));

    expect(result.error).toMatchObject({ status: 500 });
    expect(requests.some(({ path }) => path === '/auth/refresh')).toBe(false);
  });
});
