import { redirectToLogin, refreshSession } from '../auth/session-bootstrap';
import type { AuthEnvironment } from '../auth/auth-environment';
import { selectAccessToken, sessionExpired, sessionRefreshed } from '../auth/session-slice';
import type { AppStore } from '../store/store';
import { createRealtimeClient, type RealtimeClient, type SocketConnector } from './realtime-client';

/**
 * Creates the application's realtime client. Session refresh shares the REST refresh request, so a
 * simultaneous 401 and handshake rejection do not rotate the refresh cookie twice.
 */
export function createBrowserRealtime(
  store: AppStore,
  environment: AuthEnvironment,
  connect?: SocketConnector,
): RealtimeClient {
  return createRealtimeClient({
    url: environment.apiOrigin,
    getAccessToken: () => selectAccessToken(store.getState()),
    refreshAccess: async () => {
      try {
        const outcome = await refreshSession(environment);
        if (outcome.kind === 'unauthenticated') {
          store.dispatch(sessionExpired());
          redirectToLogin(environment);
          return false;
        }
        store.dispatch(sessionRefreshed(outcome.session));
        return true;
      } catch {
        return false;
      }
    },
    ...(connect === undefined ? {} : { connect }),
  });
}
