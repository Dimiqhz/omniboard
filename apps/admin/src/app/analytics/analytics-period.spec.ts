import { analyticsFlowQuerySchema } from '@omniboard/contracts';
import { ANALYTICS_PERIODS, periodRange, previousPeriodRange } from './analytics-period';

const PROJECT_ID = '5a7e1d93-2c48-4f60-a8b5-3d9c0e7f1624';
const NOW = new Date('2026-11-27T09:40:00Z');

function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / 86_400_000;
}

describe('periodRange', () => {
  it('4 недели — 28 дней, включая сегодняшний', () => {
    expect(periodRange('weeks4', NOW)).toEqual({ from: '2026-10-31', to: '2026-11-27' });
  });

  it('8 недель — 56 дней', () => {
    expect(periodRange('weeks8', NOW)).toEqual({ from: '2026-10-03', to: '2026-11-27' });
  });

  it('квартал — 91 день', () => {
    expect(periodRange('quarter', NOW)).toEqual({ from: '2026-08-29', to: '2026-11-27' });
  });

  it('сутки считаются по UTC: за минуту до полуночи UTC это ещё вчера', () => {
    const range = periodRange('weeks4', new Date('2026-11-27T23:59:00Z'));
    expect(range.to).toBe('2026-11-27');
    const next = periodRange('weeks4', new Date('2026-11-28T00:00:00Z'));
    expect(next.to).toBe('2026-11-28');
  });

  it.each(ANALYTICS_PERIODS)('период %s принимает схема запроса контракта', (period) => {
    const query = { projectId: PROJECT_ID, ...periodRange(period, NOW) };
    expect(analyticsFlowQuerySchema.safeParse(query).success).toBe(true);
  });
});

describe('previousPeriodRange', () => {
  it.each(ANALYTICS_PERIODS)('%s: той же длины и вплотную перед текущим периодом', (period) => {
    const current = periodRange(period, NOW);
    const previous = previousPeriodRange(period, NOW);

    expect(daysBetween(previous.from, previous.to)).toBe(daysBetween(current.from, current.to));
    expect(daysBetween(previous.to, current.from)).toBe(1);
    expect(analyticsFlowQuerySchema.safeParse({ projectId: PROJECT_ID, ...previous }).success).toBe(
      true,
    );
  });
});
