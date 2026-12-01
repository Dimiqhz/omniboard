import {
  fetchBaseQuery,
  type BaseQueryFn,
  type FetchArgs,
  type FetchBaseQueryError,
} from '@reduxjs/toolkit/query';
import { readAppExtra } from '../store/app-extra';
import { redirectToLogin, refreshSession } from './session-bootstrap';
import {
  selectAccessToken,
  sessionExpired,
  sessionRefreshed,
  type SessionRoot,
} from './session-slice';

const UNAUTHORIZED = 401;

function hasSession(state: unknown): state is SessionRoot {
  return typeof state === 'object' && state !== null && 'session' in state;
}

/**
 * `fetchBaseQuery` with the in-memory Bearer token; on 401 refreshes the session once via the
 * refresh cookie (shared by concurrent 401s) and retries, returning a second 401 as is. Redirects
 * to the API login if the session is gone.
 */
export const authorizedBaseQuery: BaseQueryFn<
  string | FetchArgs,
  unknown,
  FetchBaseQueryError
> = async (args, api, extraOptions) => {
  const { environment } = readAppExtra(api.extra);
  const rawBaseQuery = fetchBaseQuery({
    baseUrl: environment.apiOrigin,
    fetchFn: environment.fetch,
    prepareHeaders: (headers, { getState }) => {
      const state = getState();
      const token = hasSession(state) ? selectAccessToken(state) : null;
      if (token !== null) headers.set('Authorization', `Bearer ${token}`);
      return headers;
    },
  });

  const firstResult = await rawBaseQuery(args, api, extraOptions);
  if (firstResult.error?.status !== UNAUTHORIZED) return firstResult;

  let outcome;
  try {
    outcome = await refreshSession(environment);
  } catch {
    return firstResult;
  }
  if (outcome.kind === 'unauthenticated') {
    api.dispatch(sessionExpired());
    redirectToLogin(environment);
    return firstResult;
  }
  api.dispatch(sessionRefreshed(outcome.session));
  return rawBaseQuery(args, api, extraOptions);
};
