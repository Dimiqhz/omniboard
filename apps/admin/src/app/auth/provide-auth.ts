import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  inject,
  makeEnvironmentProviders,
  provideAppInitializer,
  type EnvironmentProviders,
} from '@angular/core';
import { authInterceptor } from './auth.interceptor';
import { SessionService } from './session.service';

/**
 * Provides `HttpClient` with the Bearer interceptor and checks sign-in via the refresh cookie
 * before the app is shown. The app reads the result, including failure and login redirect, from
 * `SessionService`.
 */
export function provideAuth(): EnvironmentProviders {
  return makeEnvironmentProviders([
    provideHttpClient(withInterceptors([authInterceptor])),
    provideAppInitializer(() => inject(SessionService).load()),
  ]);
}
