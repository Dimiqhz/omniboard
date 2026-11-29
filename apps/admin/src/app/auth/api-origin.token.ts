import { InjectionToken } from '@angular/core';
import { environment } from '../../environments/environment';

/** API origin without a path; the value comes from the build's environment file. */
export const API_ORIGIN = new InjectionToken<string>('API_ORIGIN', {
  providedIn: 'root',
  factory: () => environment.apiOrigin,
});
