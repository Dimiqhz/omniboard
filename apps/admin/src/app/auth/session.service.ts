import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { sessionResponseSchema, type SessionResponse } from '@omniboard/contracts';
import { firstValueFrom, timeout } from 'rxjs';
import { API_ORIGIN } from './api-origin.token';
import { BROWSER_LOCATION } from './browser-location';
import { buildLoginUrl } from './login-redirect';

export const SESSION_REQUEST_TIMEOUT_MS = 10_000;
const UNAUTHORIZED_STATUS = 401;

export type SessionState =
  | { readonly status: 'loading' }
  | { readonly status: 'authenticated'; readonly session: SessionResponse }
  | { readonly status: 'redirecting' }
  | { readonly status: 'failed' };

type RefreshOutcome =
  | { readonly kind: 'session'; readonly session: SessionResponse }
  | { readonly kind: 'unauthenticated' };

class InvalidSessionResponseError extends Error {
  constructor() {
    super('POST /auth/refresh: ответ не соответствует контракту сессии');
    this.name = 'InvalidSessionResponseError';
  }
}

/**
 * Admin session. The access token is held only in memory (a signal), never in `localStorage` or
 * `sessionStorage`.
 */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly http = inject(HttpClient);
  private readonly apiOrigin = inject(API_ORIGIN);
  private readonly browserLocation = inject(BROWSER_LOCATION);
  private readonly currentState = signal<SessionState>({ status: 'loading' });
  private inFlight: Promise<RefreshOutcome> | null = null;

  readonly state = this.currentState.asReadonly();
  readonly accessToken = computed(() => {
    const state = this.currentState();
    return state.status === 'authenticated' ? state.session.accessToken : null;
  });

  /**
   * Calls `POST /auth/refresh` with the refresh cookie: 200 yields a session, 401 redirects to the
   * API login page.
   */
  async load(): Promise<void> {
    this.currentState.set({ status: 'loading' });
    try {
      const outcome = await this.requestSession();
      if (outcome.kind === 'session') {
        this.currentState.set({ status: 'authenticated', session: outcome.session });
      } else {
        this.redirectToLogin();
      }
    } catch {
      this.currentState.set({ status: 'failed' });
    }
  }

  /**
   * Gets a new access token after an API 401; concurrent calls share one request because a parallel
   * use of the rotating refresh token would count as reuse. Without a session (401) redirects to
   * the API login; on network or server failure returns null and leaves state unchanged.
   */
  async refreshAccessToken(): Promise<string | null> {
    try {
      const outcome = await this.requestSession();
      if (outcome.kind === 'session') {
        this.currentState.set({ status: 'authenticated', session: outcome.session });
        return outcome.session.accessToken;
      }
      this.redirectToLogin();
      return null;
    } catch {
      return null;
    }
  }

  private requestSession(): Promise<RefreshOutcome> {
    this.inFlight ??= this.fetchSession().finally(() => {
      this.inFlight = null;
    });
    return this.inFlight;
  }

  private async fetchSession(): Promise<RefreshOutcome> {
    try {
      const body = await firstValueFrom(
        this.http
          .post<unknown>(`${this.apiOrigin}/auth/refresh`, null, { withCredentials: true })
          .pipe(timeout(SESSION_REQUEST_TIMEOUT_MS)),
      );
      const parsed = sessionResponseSchema.safeParse(body);
      if (!parsed.success) throw new InvalidSessionResponseError();
      return { kind: 'session', session: parsed.data };
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === UNAUTHORIZED_STATUS) {
        return { kind: 'unauthenticated' };
      }
      throw error;
    }
  }

  private redirectToLogin(): void {
    this.currentState.set({ status: 'redirecting' });
    this.browserLocation.assign(buildLoginUrl(this.apiOrigin, this.browserLocation.href()));
  }
}
