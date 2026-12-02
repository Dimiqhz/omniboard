export const MS_PER_DAY = 86_400_000;
const ISO_DATE_LENGTH = 10;

/** A period of whole UTC days, both ends included. */
export interface FlowPeriod {
  readonly from: string;
  readonly to: string;
  /** Start of the first day. */
  readonly startsAt: Date;
  /** Start of the day after the last one; the period is `[startsAt, endsAt)`. */
  readonly endsAt: Date;
  /** Every day of the period as `YYYY-MM-DD`. */
  readonly dates: readonly string[];
}

export function isoDateOf(at: Date): string {
  return at.toISOString().slice(0, ISO_DATE_LENGTH);
}

/**
 * `from` and `to` must be valid ISO dates with `from <= to`; this is validated by the contracts
 * schema, not here.
 */
export function flowPeriod(from: string, to: string): FlowPeriod {
  const startsAt = new Date(`${from}T00:00:00.000Z`);
  const endsAt = new Date(Date.parse(`${to}T00:00:00.000Z`) + MS_PER_DAY);
  const dates: string[] = [];
  for (let at = startsAt.getTime(); at < endsAt.getTime(); at += MS_PER_DAY) {
    dates.push(isoDateOf(new Date(at)));
  }
  return { from, to, startsAt, endsAt, dates };
}
