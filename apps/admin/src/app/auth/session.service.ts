import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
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

  readonly state = this.currentState.asReadonly();

  /**
   * Calls `POST /auth/refresh` with the refresh cookie: 200 yields a session, 401 redirects to the
   * API login page.
   */
  async load(): Promise<void> {
    this.currentState.set({ status: 'loading' });
    try {
      const body = await firstValueFrom(
        this.http
          .post<unknown>(`${this.apiOrigin}/auth/refresh`, null, { withCredentials: true })
          .pipe(timeout(SESSION_REQUEST_TIMEOUT_MS)),
      );
      const parsed = sessionResponseSchema.safeParse(body);
      this.currentState.set(
        parsed.success ? { status: 'authenticated', session: parsed.data } : { status: 'failed' },
      );
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === UNAUTHORIZED_STATUS) {
        this.currentState.set({ status: 'redirecting' });
        this.browserLocation.assign(buildLoginUrl(this.apiOrigin, this.browserLocation.href()));
        return;
      }
      this.currentState.set({ status: 'failed' });
    }
  }
}
