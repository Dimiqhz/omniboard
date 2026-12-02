import { pluralRu } from '../core/plural-ru';

const HOURS_PER_DAY = 24;
const TENTHS = 10;
const NO_VALUE = '—';
const DAY_FORMS = ['день', 'дня', 'дней'] as const;
const SAME_AS_BEFORE_THRESHOLD_DAYS = 0.05;

function roundToTenth(value: number): number {
  return Math.round(value * TENTHS) / TENTHS;
}

/** Formats a duration for a metric card in Russian (days or hours); `—` when there is no data. */
export function formatDuration(hours: number | null): string {
  if (hours === null) return NO_VALUE;
  if (hours < HOURS_PER_DAY) return hours < 1 ? '< 1 ч' : `${String(Math.round(hours))} ч`;
  const days = roundToTenth(hours / HOURS_PER_DAY);
  if (Number.isInteger(days)) return `${String(days)} ${pluralRu(days, DAY_FORMS)}`;
  return `${String(days).replace('.', ',')} дня`;
}

/**
 * Describes the change of the median against the previous period; `null` if either period has no
 * data.
 */
export function describeDurationChange(
  currentHours: number | null,
  previousHours: number | null,
  previousPeriodLabel: string,
): string | null {
  if (currentHours === null || previousHours === null) return null;
  const differenceDays = (previousHours - currentHours) / HOURS_PER_DAY;
  if (Math.abs(differenceDays) < SAME_AS_BEFORE_THRESHOLD_DAYS) {
    return `так же, как за ${previousPeriodLabel}`;
  }
  const direction = differenceDays > 0 ? 'короче' : 'длиннее';
  const amount = formatDuration(Math.abs(differenceDays) * HOURS_PER_DAY);
  return `на ${amount} ${direction}, чем за ${previousPeriodLabel}`;
}
