import type { CiProvider, PipelineStatus } from '@omniboard/contracts';

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
const SHORT_SHA_LENGTH = 7;
const NO_VALUE = '—';

export const PIPELINE_STATUS_LABELS: Readonly<Record<PipelineStatus, string>> = {
  queued: 'Ожидает',
  running: 'Выполняется',
  success: 'Прошла',
  failed: 'Ошибка',
  canceled: 'Отменена',
};

/** Counter labels for the summary above the pipeline table. */
export const PIPELINE_STATUS_SUMMARY_LABELS: Readonly<Record<PipelineStatus, string>> = {
  queued: 'ожидает',
  running: 'выполняется',
  success: 'прошли',
  failed: 'с ошибкой',
  canceled: 'отменены',
};

export const CI_PROVIDER_LABELS: Readonly<Record<CiProvider, string>> = {
  github: 'GitHub',
  gitlab: 'GitLab',
};

const pad = (value: number): string => String(value).padStart(2, '0');

/** Formats a run duration as `h:mm:ss`; `—` for an unfinished run. */
export function formatRunDuration(seconds: number | null): string {
  if (seconds === null) return NO_VALUE;
  const hours = Math.floor(seconds / SECONDS_PER_HOUR);
  const minutes = Math.floor((seconds % SECONDS_PER_HOUR) / SECONDS_PER_MINUTE);
  return `${String(hours)}:${pad(minutes)}:${pad(seconds % SECONDS_PER_MINUTE)}`;
}

/**
 * First seven characters of the SHA, as in `git log --abbrev-commit`; "—" when there is no commit.
 */
export function shortSha(sha: string | null): string {
  return sha === null ? NO_VALUE : sha.slice(0, SHORT_SHA_LENGTH);
}

const MOMENT_FORMAT = new Intl.DateTimeFormat('ru', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

/**
 * Start or update time of a run in the browser's time zone (Russian format, e.g. day, month, hours
 * and minutes); "—" when there is no value.
 */
export function formatMoment(iso: string | null): string {
  return iso === null ? NO_VALUE : MOMENT_FORMAT.format(new Date(iso));
}
