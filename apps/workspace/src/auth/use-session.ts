import { useEffect, useState } from 'react';
import type { SessionResponse } from '@omniboard/contracts';
import type { AuthEnvironment } from './auth-environment';
import { buildLoginUrl } from './login-redirect';
import { requestSession, type SessionOutcome } from './session-request';

export const SESSION_REQUEST_TIMEOUT_MS = 10_000;

export type SessionState =
  | { readonly status: 'loading' }
  | { readonly status: 'authenticated'; readonly session: SessionResponse }
  | { readonly status: 'redirecting' }
  | { readonly status: 'failed' };

/**
 * In-flight `/auth/refresh` request per environment, shared by concurrent callers and never aborted
 * on unmount. Aborting would lose the rotated cookie, and later reuse of the old one revokes the
 * whole session.
 */
const requestsInFlight = new WeakMap<AuthEnvironment, Promise<SessionOutcome>>();

function sharedSessionRequest(environment: AuthEnvironment): Promise<SessionOutcome> {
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

/**
 * Obtains the session on mount and returns its state and a retry function. The access token lives
 * only in React state, never in `localStorage`, `sessionStorage` or a client cookie.
 */
export function useSession(environment: AuthEnvironment): {
  state: SessionState;
  retry: () => void;
} {
  const [state, setState] = useState<SessionState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isCancelled = false;

    sharedSessionRequest(environment)
      .then((outcome) => {
        if (isCancelled) return;
        if (outcome.kind === 'authenticated') {
          setState({ status: 'authenticated', session: outcome.session });
          return;
        }
        setState({ status: 'redirecting' });
        environment.redirect(buildLoginUrl(environment.apiOrigin, environment.currentHref()));
      })
      .catch(() => {
        if (!isCancelled) setState({ status: 'failed' });
      });

    return () => {
      isCancelled = true;
    };
  }, [environment, attempt]);

  return {
    state,
    retry: () => {
      setState({ status: 'loading' });
      setAttempt((value) => value + 1);
    },
  };
}
