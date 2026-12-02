export interface BillingPeriod {
  readonly start: Date;
  readonly end: Date;
}

const MONTHS_PER_YEAR = 12;

/**
 * Returns the same day and UTC time `months` later; a day missing from that month becomes its last
 * day.
 */
function addMonthsUtc(anchor: Date, months: number): Date {
  const totalMonths = anchor.getUTCFullYear() * MONTHS_PER_YEAR + anchor.getUTCMonth() + months;
  const year = Math.floor(totalMonths / MONTHS_PER_YEAR);
  const month = totalMonths % MONTHS_PER_YEAR;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      year,
      month,
      Math.min(anchor.getUTCDate(), lastDay),
      anchor.getUTCHours(),
      anchor.getUTCMinutes(),
      anchor.getUTCSeconds(),
      anchor.getUTCMilliseconds(),
    ),
  );
}

/**
 * Returns the monthly period containing `now`, derived from the subscription anchor since periods
 * are not stored. Before the anchor, the first period applies.
 */
export function billingPeriodAt(anchor: Date, now: Date): BillingPeriod {
  const monthsSinceAnchor =
    (now.getUTCFullYear() - anchor.getUTCFullYear()) * MONTHS_PER_YEAR +
    (now.getUTCMonth() - anchor.getUTCMonth());
  let elapsedPeriods = Math.max(0, monthsSinceAnchor);
  if (elapsedPeriods > 0 && addMonthsUtc(anchor, elapsedPeriods).getTime() > now.getTime()) {
    elapsedPeriods -= 1;
  }
  return {
    start: addMonthsUtc(anchor, elapsedPeriods),
    end: addMonthsUtc(anchor, elapsedPeriods + 1),
  };
}
