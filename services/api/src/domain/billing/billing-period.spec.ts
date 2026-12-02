import { describe, expect, it } from 'vitest';
import { billingPeriodAt } from './billing-period.js';

function iso(date: Date): string {
  return date.toISOString();
}

describe('billingPeriodAt', () => {
  it('is the month that starts at the anchor while now is inside it', () => {
    const period = billingPeriodAt(
      new Date('2026-11-01T00:00:00.000Z'),
      new Date('2026-11-16T12:00:00.000Z'),
    );

    expect([iso(period.start), iso(period.end)]).toEqual([
      '2026-11-01T00:00:00.000Z',
      '2026-12-01T00:00:00.000Z',
    ]);
  });

  it('moves to the next period at the exact end of the previous one', () => {
    const period = billingPeriodAt(
      new Date('2026-11-01T00:00:00.000Z'),
      new Date('2026-12-01T00:00:00.000Z'),
    );

    expect(iso(period.start)).toBe('2026-12-01T00:00:00.000Z');
  });

  it('derives the period in force after several months nothing renewed', () => {
    const period = billingPeriodAt(
      new Date('2026-03-10T08:30:00.000Z'),
      new Date('2027-01-09T00:00:00.000Z'),
    );

    expect([iso(period.start), iso(period.end)]).toEqual([
      '2026-12-10T08:30:00.000Z',
      '2027-01-10T08:30:00.000Z',
    ]);
  });

  it('clamps a day the month lacks without drifting the following periods', () => {
    const anchor = new Date('2026-01-31T10:00:00.000Z');

    const february = billingPeriodAt(anchor, new Date('2026-03-01T00:00:00.000Z'));
    const march = billingPeriodAt(anchor, new Date('2026-04-01T00:00:00.000Z'));

    expect([iso(february.start), iso(february.end)]).toEqual([
      '2026-02-28T10:00:00.000Z',
      '2026-03-31T10:00:00.000Z',
    ]);
    expect(iso(march.start)).toBe('2026-03-31T10:00:00.000Z');
  });

  it('crosses the year boundary', () => {
    const period = billingPeriodAt(
      new Date('2026-11-15T00:00:00.000Z'),
      new Date('2027-01-20T00:00:00.000Z'),
    );

    expect([iso(period.start), iso(period.end)]).toEqual([
      '2027-01-15T00:00:00.000Z',
      '2027-02-15T00:00:00.000Z',
    ]);
  });

  it('is the first period when now is before the anchor', () => {
    const period = billingPeriodAt(
      new Date('2026-11-15T00:00:00.000Z'),
      new Date('2026-11-01T00:00:00.000Z'),
    );

    expect([iso(period.start), iso(period.end)]).toEqual([
      '2026-11-15T00:00:00.000Z',
      '2026-12-15T00:00:00.000Z',
    ]);
  });
});
