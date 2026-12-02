import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorBodySchema, type PlanDowngradeDetails } from '@omniboard/contracts';
import { describeApiError } from '../core/errors/describe-api-error';

export type DowngradeViolation = PlanDowngradeDetails['violations'][number];

/**
 * Why a plan change failed: a user-facing message and, if the server named it, what blocks the
 * change.
 */
export interface BillingFailure {
  readonly message: string;
  readonly violations: readonly DowngradeViolation[];
}

const STATUS_CONFLICT = 409;

const DOWNGRADE_BLOCKED_MESSAGE =
  'Нельзя перейти на этот тариф: в организации больше, чем он вмещает. Освободите лишнее и повторите';

function isDowngradeDetails(details: unknown): details is PlanDowngradeDetails {
  return typeof details === 'object' && details !== null && 'violations' in details;
}

export function describeBillingFailure(error: unknown): BillingFailure {
  if (error instanceof HttpErrorResponse && error.status === STATUS_CONFLICT) {
    const body = apiErrorBodySchema.safeParse(error.error);
    if (body.success && body.data.error.code === 'PLAN_DOWNGRADE_BLOCKED') {
      const { details } = body.data.error;
      return {
        message: DOWNGRADE_BLOCKED_MESSAGE,
        violations: isDowngradeDetails(details) ? details.violations : [],
      };
    }
  }
  return { message: describeApiError(error), violations: [] };
}
