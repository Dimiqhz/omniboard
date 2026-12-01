import { sessionRefreshed } from '../auth/session-slice';
import { createAppStore } from '../store/store';
import { API_ORIGIN, SESSION, createTestEnvironment, jsonResponse } from '../test/auth-fixtures';
import { createFakeConnection } from '../test/fake-socket';
import { createBrowserRealtime } from './browser-realtime';

function setup(refreshResponse: () => Response | Promise<Response>) {
  const fetchFn = vi.fn<typeof fetch>(() => Promise.resolve(refreshResponse()));
  const { environment, redirect } = createTestEnvironment(fetchFn);
  const store = createAppStore(environment);
  const connection = createFakeConnection();
  const client = createBrowserRealtime(store, environment, connection.connector);
  client.start();
  return { store, redirect, fetchFn, client, ...connection };
}

describe('createBrowserRealtime', () => {
  it('connects to the API origin with the access token held in the store', () => {
    const { store, handshakeUrl, handshakeToken } = setup(() => jsonResponse(200, SESSION));
    store.dispatch(sessionRefreshed(SESSION));
    expect(handshakeUrl()).toBe(API_ORIGIN);
    expect(handshakeToken()).toBe(SESSION.accessToken);
  });

  it('has no token before the session exists', () => {
    const { handshakeToken } = setup(() => jsonResponse(200, SESSION));
    expect(handshakeToken()).toBeNull();
  });

  it('stores the refreshed session and reconnects after an unauthorized handshake', async () => {
    const refreshed = { ...SESSION, accessToken: 'access-token-two' };
    const { store, socket, handshakeToken, fetchFn } = setup(() => jsonResponse(200, refreshed));
    socket.handshakeRefused('unauthorized');
    await vi.waitFor(() => {
      expect(socket.connectCalls).toBe(2);
    });
    expect(handshakeToken()).toBe('access-token-two');
    expect(store.getState().session.status).toBe('authenticated');
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it('ends the session and goes to the login page when refresh finds no session', async () => {
    const { store, socket, redirect } = setup(() => jsonResponse(401, {}));
    socket.handshakeRefused('unauthorized');
    await vi.waitFor(() => {
      expect(redirect).toHaveBeenCalledTimes(1);
    });
    expect(store.getState().session.status).toBe('redirecting');
    expect(socket.connectCalls).toBe(1);
  });

  it('leaves the session alone and stays disconnected when refresh fails on the network', async () => {
    const { store, socket, redirect, fetchFn } = setup(() => {
      throw new TypeError('network down');
    });
    store.dispatch(sessionRefreshed(SESSION));
    socket.handshakeRefused('unauthorized');
    await vi.waitFor(() => {
      expect(fetchFn).toHaveBeenCalledTimes(1);
    });
    await Promise.resolve();
    expect(store.getState().session.status).toBe('authenticated');
    expect(redirect).not.toHaveBeenCalled();
    expect(socket.connectCalls).toBe(1);
  });
});
