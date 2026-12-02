import * as z from 'zod';

/**
 * Metric definitions shared by server and clients (all times UTC):
 *
 * - **done** is the last non-archived column of a board by rank (a board with a single column has
 * no done);
 * - **start** of a card is its first move out of the first column, or its creation when it was
 * created outside it;
 * - **completed** is a card whose latest column, before it was archived or the period ended, is
 * done; it completed when it last entered that column, so a re-entry counts once and a card that
 * left done and stayed out is not completed;
 * - **lead time** is completion − creation, **cycle time** is completion − start;
 * - **throughput** is the number of completions per day or ISO week (Monday) of the period;
 * - **cumulative flow** is the number of cards per column at the end of every day; an archived card
 * is not counted from the moment it was archived;
 * - **WIP** is the number of cards that are in a column now and not archived, among those created
 * by the end of the period (for a period that ends today, all of them);
 * - **assignee** is the card's assignee; cards without one form the group with `userId: null`;
 * completed and the cycle time medians cover completions of the period, `inProgress` the cards that
 * started and are not completed at the end of the period.
 */
const countSchema = z.number().int().min(0);
const hoursSchema = z.number().min(0).nullable();

export const durationStatsSchema = z.strictObject({
  /** Number of completed cards the statistics are built from. */
  count: countSchema,
  medianHours: hoursSchema,
  p85Hours: hoursSchema,
  averageHours: hoursSchema,
});

export const flowColumnSchema = z.strictObject({
  columnId: z.uuid(),
  boardId: z.uuid(),
  name: z.string(),
  wipLimit: z.number().int().min(1).nullable(),
  isDone: z.boolean(),
});

export const flowReportSchema = z.strictObject({
  from: z.iso.date(),
  to: z.iso.date(),
  columns: z.array(flowColumnSchema),
  throughput: z.strictObject({
    daily: z.array(z.strictObject({ date: z.iso.date(), completed: countSchema })),
    weekly: z.array(z.strictObject({ weekStart: z.iso.date(), completed: countSchema })),
  }),
  leadTime: durationStatsSchema,
  cycleTime: durationStatsSchema,
  cumulativeFlow: z.strictObject({
    dates: z.array(z.iso.date()),
    series: z.array(
      z.strictObject({
        columnId: z.uuid(),
        /** Cards in the column at the end of each day of `dates`. */
        counts: z.array(countSchema),
      }),
    ),
  }),
  wipByColumn: z.array(
    z.strictObject({
      columnId: z.uuid(),
      count: countSchema,
      wipLimit: z.number().int().min(1).nullable(),
    }),
  ),
  byAssignee: z.array(
    z.strictObject({
      userId: z.uuid().nullable(),
      displayName: z.string().nullable(),
      completed: countSchema,
      medianCycleTimeHours: hoursSchema,
      inProgress: countSchema,
    }),
  ),
});

export type DurationStats = z.infer<typeof durationStatsSchema>;
export type FlowColumn = z.infer<typeof flowColumnSchema>;
export type FlowReport = z.infer<typeof flowReportSchema>;
