export const ANALYTICS_PERIODS = ['weeks4', 'weeks8', 'quarter'] as const;

export type AnalyticsPeriod = (typeof ANALYTICS_PERIODS)[number];

export const DEFAULT_ANALYTICS_PERIOD: AnalyticsPeriod = 'weeks8';

export const PERIOD_LABELS: Readonly<Record<AnalyticsPeriod, string>> = {
  weeks4: 'Последние 4 недели',
  weeks8: '8 недель',
  quarter: 'Квартал',
};

export const PREVIOUS_PERIOD_LABELS: Readonly<Record<AnalyticsPeriod, string>> = {
  weeks4: 'прошлые 4 недели',
  weeks8: 'прошлые 8 недель',
  quarter: 'прошлый квартал',
};

const PERIOD_DAYS: Readonly<Record<AnalyticsPeriod, number>> = {
  weeks4: 28,
  weeks8: 56,
  quarter: 91,
};

const MS_PER_DAY = 86_400_000;
const ISO_DATE_LENGTH = 10;

export interface DateRange {
  readonly from: string;
  readonly to: string;
}

function toIsoDate(milliseconds: number): string {
  return new Date(milliseconds).toISOString().slice(0, ISO_DATE_LENGTH);
}

function endingAt(lastDayMs: number, days: number): DateRange {
  return { from: toIsoDate(lastDayMs - (days - 1) * MS_PER_DAY), to: toIsoDate(lastDayMs) };
}

function utcDayStart(moment: Date): number {
  return Date.parse(toIsoDate(moment.getTime()));
}

/** The period ending on and including today (UTC), matching the server. */
export function periodRange(period: AnalyticsPeriod, today: Date): DateRange {
  return endingAt(utcDayStart(today), PERIOD_DAYS[period]);
}

/** The period of the same length immediately before the current one, used to compare cycle time. */
export function previousPeriodRange(period: AnalyticsPeriod, today: Date): DateRange {
  const currentStart = utcDayStart(today) - (PERIOD_DAYS[period] - 1) * MS_PER_DAY;
  return endingAt(currentStart - MS_PER_DAY, PERIOD_DAYS[period]);
}
