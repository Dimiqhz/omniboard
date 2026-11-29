import type { SessionResponse } from '@omniboard/contracts';

/** A session opened by login or registration: the client response body and the cookie value. */
export interface OpenedSession {
  readonly session: SessionResponse;
  readonly refreshToken: string;
}

/** `refreshToken` is `null` for a grace-window repeat: keep the existing cookie. */
export interface RefreshedSession {
  readonly session: SessionResponse;
  readonly refreshToken: string | null;
}
