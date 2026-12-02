import { DomainError } from './domain-error.js';

/**
 * The period holds more card events than one report may read; use a shorter period or a smaller
 * team.
 */
export class AnalyticsRangeTooLargeError extends DomainError {
  readonly code = 'ANALYTICS_RANGE_TOO_LARGE';

  constructor(readonly maxEvents: number) {
    super(`The period holds more than ${String(maxEvents)} card events.`);
  }
}
