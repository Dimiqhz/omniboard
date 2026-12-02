import { PIPELINE_STATUSES } from '@omniboard/contracts';
import {
  PIPELINE_STATUS_LABELS,
  PIPELINE_STATUS_SUMMARY_LABELS,
  formatMoment,
  formatRunDuration,
  shortSha,
} from './pipeline-run-format';

describe('formatRunDuration', () => {
  it.each([
    [0, '0:00:00'],
    [5, '0:00:05'],
    [95, '0:01:35'],
    [3599, '0:59:59'],
    [3600, '1:00:00'],
    [3723, '1:02:03'],
    [36_000 + 61, '10:01:01'],
  ])('%i с → %s', (seconds, expected) => {
    expect(formatRunDuration(seconds)).toBe(expected);
  });

  it('прогон не закончен — «—»', () => {
    expect(formatRunDuration(null)).toBe('—');
  });
});

describe('shortSha', () => {
  it('берёт семь первых символов', () => {
    expect(shortSha('3f2a9c1d5e7b9a0c')).toBe('3f2a9c1');
  });

  it('короткий SHA от провайдера не дополняет и не режет', () => {
    expect(shortSha('3f2a9c')).toBe('3f2a9c');
  });

  it('нет коммита — «—»', () => {
    expect(shortSha(null)).toBe('—');
  });
});

describe('formatMoment', () => {
  it('нет значения — «—»', () => {
    expect(formatMoment(null)).toBe('—');
  });

  it('показывает время в часовом поясе браузера', () => {
    const iso = '2026-12-01T10:41:00.000Z';
    const date = new Date(iso);
    const time = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
    expect(formatMoment(iso)).toContain(time);
  });
});

describe('подписи статусов', () => {
  it('есть для каждого статуса контракта, на русском и без повторов', () => {
    for (const labels of [PIPELINE_STATUS_LABELS, PIPELINE_STATUS_SUMMARY_LABELS]) {
      expect(Object.keys(labels).sort()).toEqual([...PIPELINE_STATUSES].sort());
      expect(new Set(Object.values(labels)).size).toBe(PIPELINE_STATUSES.length);
      expect(Object.values(labels).every((label) => /^[а-яё ]+$/i.test(label))).toBe(true);
    }
  });
});
