import type { AuthEnvironment } from './auth-environment';
import { buildLoginUrl } from './login-redirect';
import { requestSession, type SessionOutcome } from './session-request';

export const SESSION_REQUEST_TIMEOUT_MS = 10_000;

const requestsInFlight = new WeakMap<AuthEnvironment, Promise<SessionOutcome>>();

/** Obtains an access token using the refresh cookie. The request is not retried automatically. */
export function refreshSession(environment: AuthEnvironment): Promise<SessionOutcome> {
  const existing = requestsInFlight.get(environment);
  if (existing) return existing;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, SESSION_REQUEST_TIMEOUT_MS);
  const request = requestSession(
    environment.fetch,
    environment.apiOrigin,
    controller.signal,
  ).finally(() => {
    clearTimeout(timeoutId);
    requestsInFlight.delete(environment);
  });
  requestsInFlight.set(environment, request);
  return request;
}

/** Redirects to the shared API login page, which returns to the current URL after sign-in. */
export function redirectToLogin(environment: AuthEnvironment): void {
  environment.redirect(buildLoginUrl(environment.apiOrigin, environment.currentHref()));
}
