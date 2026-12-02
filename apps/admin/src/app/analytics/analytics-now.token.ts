import { InjectionToken } from '@angular/core';

/** Current time from which the period is computed; tests provide a fixed value. */
export const ANALYTICS_NOW = new InjectionToken<() => Date>('ANALYTICS_NOW', {
  providedIn: 'root',
  factory: () => () => new Date(),
});
