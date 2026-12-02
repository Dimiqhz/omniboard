import type { FlowReport } from '@omniboard/contracts';
import type { ChartColorToken, FlowChartData } from './chart/flow-chart-data';

export interface WipRow {
  readonly columnId: string;
  readonly name: string;
  readonly count: number;
  readonly wipLimit: number | null;
  readonly isOverLimit: boolean;
}

export interface AssigneeRow {
  readonly key: string;
  readonly name: string;
  readonly completed: number;
  readonly medianCycleTimeHours: number | null;
  readonly inProgress: number;
}

export const UNASSIGNED_LABEL = 'Без исполнителя';

const DONE_COLOR: ChartColorToken = 'status-success';
const OPEN_COLUMN_COLORS: readonly ChartColorToken[] = [
  'accent-fill',
  'chart-series',
  'border-strong',
  'text-primary',
];
const THROUGHPUT_LABEL = 'Закрыто';
const ISO_DATE_PARTS = 3;

/** Formats `2026-11-23` as `23.11` for axis labels, without time zone conversion. */
export function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-');
  return parts.length === ISO_DATE_PARTS ? `${parts[2] ?? ''}.${parts[1] ?? ''}` : isoDate;
}

export function buildThroughputChart(report: FlowReport): FlowChartData {
  const weeks = report.throughput.weekly;
  return {
    labels: weeks.map((week) => formatShortDate(week.weekStart)),
    datasets: [
      {
        label: THROUGHPUT_LABEL,
        values: weeks.map((week) => week.completed),
        color: 'accent-fill',
      },
    ],
  };
}

/**
 * Builds the cumulative flow chart with one series per column: the done column first (nearest the
 * axis), the others stacked above it in reverse board order.
 */
export function buildCumulativeFlowChart(report: FlowReport): FlowChartData {
  const countsByColumn = new Map(
    report.cumulativeFlow.series.map((series) => [series.columnId, series.counts]),
  );
  const ordered = [
    ...report.columns.filter((column) => column.isDone),
    ...report.columns.filter((column) => !column.isDone).reverse(),
  ];
  let openIndex = 0;
  return {
    labels: report.cumulativeFlow.dates.map(formatShortDate),
    datasets: ordered.map((column) => {
      const color = column.isDone
        ? DONE_COLOR
        : (OPEN_COLUMN_COLORS[openIndex++ % OPEN_COLUMN_COLORS.length] ?? 'chart-series');
      return { label: column.name, values: countsByColumn.get(column.columnId) ?? [], color };
    }),
  };
}

export function buildWipRows(report: FlowReport): WipRow[] {
  const names = new Map(report.columns.map((column) => [column.columnId, column.name]));
  return report.wipByColumn.map(({ columnId, count, wipLimit }) => ({
    columnId,
    name: names.get(columnId) ?? columnId,
    count,
    wipLimit,
    isOverLimit: wipLimit !== null && count > wipLimit,
  }));
}

/** Sorts rows by completed count, descending; the unassigned row is always last. */
export function buildAssigneeRows(report: FlowReport): AssigneeRow[] {
  const rows = report.byAssignee.map((item) => ({
    key: item.userId ?? 'unassigned',
    name: item.userId === null ? UNASSIGNED_LABEL : (item.displayName ?? item.userId),
    completed: item.completed,
    medianCycleTimeHours: item.medianCycleTimeHours,
    inProgress: item.inProgress,
  }));
  return rows.sort(
    (left, right) =>
      Number(left.key === 'unassigned') - Number(right.key === 'unassigned') ||
      right.completed - left.completed ||
      left.name.localeCompare(right.name, 'ru'),
  );
}

export function countCompleted(report: FlowReport): number {
  return report.throughput.weekly.reduce((sum, week) => sum + week.completed, 0);
}
