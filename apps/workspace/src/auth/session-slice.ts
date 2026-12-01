import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { SessionResponse } from '@omniboard/contracts';
import type { AppExtra } from '../store/app-extra';
import { redirectToLogin, refreshSession } from './session-bootstrap';
import type { SessionOutcome } from './session-request';

export type SessionUser = SessionResponse['user'];

/**
 * The access token lives only here, in memory: never in `localStorage`, `sessionStorage` or a
 * client cookie.
 */
export type SessionState =
  | { readonly status: 'idle' | 'loading' | 'redirecting' | 'failed' }
  | {
      readonly status: 'authenticated';
      readonly accessToken: string;
      readonly user: SessionUser;
    };

export interface SessionRoot {
  readonly session: SessionState;
}

function createInitialState(): SessionState {
  return { status: 'idle' };
}

/**
 * Starts the session from the refresh cookie, or redirects to the API login if there is none.
 * Repeated dispatches while the request is pending do nothing.
 */
export const bootstrapSession = createAsyncThunk<
  SessionOutcome,
  undefined,
  { state: SessionRoot; extra: AppExtra }
>(
  'session/bootstrap',
  async (_argument, { extra }) => {
    const outcome = await refreshSession(extra.environment);
    if (outcome.kind === 'unauthenticated') redirectToLogin(extra.environment);
    return outcome;
  },
  { condition: (_argument, { getState }) => getState().session.status !== 'loading' },
);

export const sessionSlice = createSlice({
  name: 'session',
  initialState: createInitialState(),
  reducers: {
    sessionRefreshed: (_state, action: PayloadAction<SessionResponse>): SessionState => ({
      status: 'authenticated',
      accessToken: action.payload.accessToken,
      user: action.payload.user,
    }),
    sessionExpired: (): SessionState => ({ status: 'redirecting' }),
  },
  extraReducers: (builder) => {
    builder
      .addCase(bootstrapSession.pending, (): SessionState => ({ status: 'loading' }))
      .addCase(bootstrapSession.fulfilled, (_state, action): SessionState => {
        const outcome = action.payload;
        return outcome.kind === 'authenticated'
          ? {
              status: 'authenticated',
              accessToken: outcome.session.accessToken,
              user: outcome.session.user,
            }
          : { status: 'redirecting' };
      })
      .addCase(bootstrapSession.rejected, (): SessionState => ({ status: 'failed' }));
  },
});

export const { sessionRefreshed, sessionExpired } = sessionSlice.actions;

export function selectAccessToken(state: SessionRoot): string | null {
  return state.session.status === 'authenticated' ? state.session.accessToken : null;
}
