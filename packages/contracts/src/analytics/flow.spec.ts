import { describe, expect, it } from 'vitest';

import { API_ERROR_CODES, apiErrorBodySchema } from '../api-error/api-error-body.js';
import { ANALYTICS_MAX_RANGE_DAYS, analyticsFlowQuerySchema } from './flow-query.js';
import { flowReportSchema } from './flow-report.js';

const PROJECT_ID = '5a7e1d93-2c48-4f60-a8b5-3d9c0e7f1624';
const COLUMN_ID = '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594';

describe('analyticsFlowQuerySchema', () => {
  it('accepts a project with a period and optionally a team role', () => {
    const query = { projectId: PROJECT_ID, from: '2026-11-01', to: '2026-11-07' };
    expect(analyticsFlowQuerySchema.parse(query)).toEqual(query);
    expect(analyticsFlowQuerySchema.parse({ ...query, roleId: COLUMN_ID }).roleId).toBe(COLUMN_ID);
  });

  it('accepts a single day and the longest period', () => {
    const single = { projectId: PROJECT_ID, from: '2026-11-01', to: '2026-11-01' };
    expect(analyticsFlowQuerySchema.safeParse(single).success).toBe(true);
    const longest = { projectId: PROJECT_ID, from: '2026-01-01', to: '2026-04-03' };
    expect(ANALYTICS_MAX_RANGE_DAYS).toBe(92);
    expect(analyticsFlowQuerySchema.safeParse(longest).success).toBe(true);
  });

  it('rejects a period one day longer than the maximum', () => {
    const tooLong = { projectId: PROJECT_ID, from: '2026-01-01', to: '2026-04-04' };
    expect(analyticsFlowQuerySchema.safeParse(tooLong).success).toBe(false);
  });

  it('rejects a period that ends before it starts', () => {
    const backwards = { projectId: PROJECT_ID, from: '2026-11-02', to: '2026-11-01' };
    expect(analyticsFlowQuerySchema.safeParse(backwards).success).toBe(false);
  });

  it.each([
    ['a datetime instead of a date', { from: '2026-11-01T00:00:00Z' }],
    ['a date that does not exist', { to: '2026-02-30' }],
    ['a project id that is not a uuid', { projectId: 'p1' }],
    ['a role id that is not a uuid', { roleId: 'dev' }],
    ['an unknown key', { limit: '10' }],
  ])('rejects %s', (_name, override) => {
    const query = { projectId: PROJECT_ID, from: '2026-11-01', to: '2026-11-07', ...override };
    expect(analyticsFlowQuerySchema.safeParse(query).success).toBe(false);
  });

  it('requires every mandatory key', () => {
    expect(analyticsFlowQuerySchema.safeParse({ projectId: PROJECT_ID }).success).toBe(false);
  });
});

describe('flowReportSchema', () => {
  const report = {
    from: '2026-11-01',
    to: '2026-11-02',
    columns: [
      { columnId: COLUMN_ID, boardId: PROJECT_ID, name: 'Готово', wipLimit: null, isDone: true },
    ],
    throughput: {
      daily: [
        { date: '2026-11-01', completed: 1 },
        { date: '2026-11-02', completed: 0 },
      ],
      weekly: [{ weekStart: '2026-10-26', completed: 1 }],
    },
    leadTime: { count: 1, medianHours: 30, p85Hours: 30, averageHours: 30 },
    cycleTime: { count: 0, medianHours: null, p85Hours: null, averageHours: null },
    cumulativeFlow: {
      dates: ['2026-11-01', '2026-11-02'],
      series: [{ columnId: COLUMN_ID, counts: [1, 1] }],
    },
    wipByColumn: [{ columnId: COLUMN_ID, count: 1, wipLimit: null }],
    byAssignee: [
      { userId: null, displayName: null, completed: 1, medianCycleTimeHours: null, inProgress: 0 },
    ],
  };

  it('accepts a complete report', () => {
    expect(flowReportSchema.parse(report)).toEqual(report);
  });

  it('rejects a negative count and a negative duration', () => {
    const negativeCount = {
      ...report,
      wipByColumn: [{ columnId: COLUMN_ID, count: -1, wipLimit: null }],
    };
    expect(flowReportSchema.safeParse(negativeCount).success).toBe(false);
    const negativeHours = { ...report, leadTime: { ...report.leadTime, medianHours: -1 } };
    expect(flowReportSchema.safeParse(negativeHours).success).toBe(false);
  });

  it('rejects an unknown key', () => {
    expect(flowReportSchema.safeParse({ ...report, extra: 1 }).success).toBe(false);
  });
});

describe('ANALYTICS_RANGE_TOO_LARGE', () => {
  it('is an error code the API body accepts', () => {
    expect(API_ERROR_CODES).toContain('ANALYTICS_RANGE_TOO_LARGE');
    const body = { error: { code: 'ANALYTICS_RANGE_TOO_LARGE', message: 'Слишком много событий' } };
    expect(apiErrorBodySchema.safeParse(body).success).toBe(true);
  });
});
