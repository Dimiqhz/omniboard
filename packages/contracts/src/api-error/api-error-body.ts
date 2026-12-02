import * as z from 'zod';
import { billingPlanSchema } from '../billing/billing-plan.js';

export const API_ERROR_CODES = [
  'NOT_FOUND',
  'VALIDATION_FAILED',
  'WIP_LIMIT_EXCEEDED',
  'VERSION_CONFLICT',
  'COLUMN_NOT_EMPTY',
  'INVALID_POSITION',
  'LIMIT_EXCEEDED',
  'LAST_OWNER_REQUIRED',
  'ROLE_NAME_TAKEN',
  'PROJECT_KEY_TAKEN',
  'ROLE_IN_USE',
  'PERMISSION_DEPENDENCY',
  'ALREADY_MEMBER',
  'INVITATION_INVALID',
  'PLAN_LIMIT_EXCEEDED',
  'PLAN_DOWNGRADE_BLOCKED',
  'ANALYTICS_RANGE_TOO_LARGE',
  'CI_PROVIDER_UNAVAILABLE',
  'CI_REPOSITORY_NOT_ALLOWED',
  'WEBHOOK_SIGNATURE_INVALID',
  'PAYLOAD_TOO_LARGE',
  'INTERNAL',
] as const;

export const apiErrorCodeSchema = z.enum(API_ERROR_CODES);

export const PLAN_LIMIT_RESOURCES = ['boards', 'seats'] as const;

const planLimitResourceSchema = z.enum(PLAN_LIMIT_RESOURCES);

/** Details of `PLAN_LIMIT_EXCEEDED`: which limit of which plan stopped the action. */
export const planLimitDetailsSchema = z.strictObject({
  resource: planLimitResourceSchema,
  limit: z.number().int().min(1),
  plan: billingPlanSchema,
});

/**
 * Details of `PLAN_DOWNGRADE_BLOCKED`: per resource, what must be removed before the target plan
 * fits.
 */
export const planDowngradeDetailsSchema = z.strictObject({
  plan: billingPlanSchema,
  violations: z.array(
    z.strictObject({
      resource: planLimitResourceSchema,
      limit: z.number().int().min(1),
      used: z.number().int().min(0),
    }),
  ),
});

export const apiErrorBodySchema = z.strictObject({
  error: z.strictObject({
    code: apiErrorCodeSchema,
    message: z.string(),
    details: z.union([planLimitDetailsSchema, planDowngradeDetailsSchema]).optional(),
  }),
});

export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;
export type PlanLimitDetails = z.infer<typeof planLimitDetailsSchema>;
export type PlanDowngradeDetails = z.infer<typeof planDowngradeDetailsSchema>;
export type ApiErrorBody = z.infer<typeof apiErrorBodySchema>;
