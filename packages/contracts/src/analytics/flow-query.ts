import * as z from 'zod';

/** Maximum period of one request: `to − from`, in days. */
export const ANALYTICS_MAX_RANGE_DAYS = 92;

const MS_PER_DAY = 86_400_000;

/**
 * Query of `GET /organizations/:organizationId/analytics/flow`; `from` and `to` are inclusive UTC
 * calendar days. `roleId` selects a team: only cards assigned to members holding that custom role
 * are counted.
 */
export const analyticsFlowQuerySchema = z
  .strictObject({
    projectId: z.uuid(),
    from: z.iso.date(),
    to: z.iso.date(),
    roleId: z.uuid().optional(),
  })
  .refine(
    ({ from, to }) => {
      const days = (Date.parse(to) - Date.parse(from)) / MS_PER_DAY;
      return days >= 0 && days <= ANALYTICS_MAX_RANGE_DAYS;
    },
    {
      error: `to must not precede from and may be at most ${String(ANALYTICS_MAX_RANGE_DAYS)} days after it`,
      path: ['to'],
    },
  );

export type AnalyticsFlowQuery = z.infer<typeof analyticsFlowQuerySchema>;
