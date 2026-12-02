import { HttpErrorResponse, type HttpInterceptorFn, type HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { API_ORIGIN } from './api-origin.token';
import { SessionService } from './session.service';

const UNAUTHORIZED_STATUS = 401;

function withBearer(request: HttpRequest<unknown>, token: string): HttpRequest<unknown> {
  return request.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
}

function needsAccessToken(url: string, apiOrigin: string): boolean {
  if (url === `${apiOrigin}/auth/me`) return true;
  return url.startsWith(`${apiOrigin}/`) && !url.startsWith(`${apiOrigin}/auth/`);
}

/**
 * Adds the Bearer token; on 401 refreshes the session once via the refresh cookie and retries. A
 * second 401 is returned to the caller as is, so there is no loop.
 */
export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const session = inject(SessionService);
  const apiOrigin = inject(API_ORIGIN);
  if (!needsAccessToken(request.url, apiOrigin)) return next(request);

  const token = session.accessToken();
  const authorized = token === null ? request : withBearer(request, token);
  return next(authorized).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== UNAUTHORIZED_STATUS) {
        return throwError(() => error);
      }
      return from(session.refreshAccessToken()).pipe(
        switchMap((fresh) =>
          fresh === null ? throwError(() => error) : next(withBearer(request, fresh)),
        ),
      );
    }),
  );
};
