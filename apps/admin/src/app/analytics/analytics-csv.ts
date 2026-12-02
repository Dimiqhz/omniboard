import type { FlowReport } from '@omniboard/contracts';
import { buildAssigneeRows } from './flow-series';

export type CsvCell = string | number | null;
export type CsvRow = readonly CsvCell[];

const BYTE_ORDER_MARK = '﻿';
const LINE_BREAK = '\r\n';
const FORMULA_START = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[",\r\n]/;
const FORMULA_GUARD = "'";

function toCell(cell: CsvCell): string {
  if (cell === null) return '';
  if (typeof cell === 'number') return String(cell);
  const guarded = FORMULA_START.test(cell) ? `${FORMULA_GUARD}${cell}` : cell;
  return NEEDS_QUOTES.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded;
}

/**
 * Produces RFC 4180 CSV for Excel (comma, CRLF, doubled quotes, leading BOM). Text starting with
 * `=`, `+`, `-`, `@`, tab or CR is prefixed with `'` to prevent formula injection; numbers are left
 * as is.
 */
export function toCsv(rows: readonly CsvRow[]): string {
  const body = rows.map((row) => row.map(toCell).join(',') + LINE_BREAK).join('');
  return BYTE_ORDER_MARK + body;
}

const HEADER: CsvRow = ['Раздел', 'Группа', 'Показатель', 'Значение'];

export function buildReportCsvRows(report: FlowReport): CsvRow[] {
  const columnNames = new Map(report.columns.map((column) => [column.columnId, column.name]));
  const rows: CsvRow[] = [
    HEADER,
    ['Сводка', report.from, 'Время цикла, медиана, ч', report.cycleTime.medianHours],
    ['Сводка', report.from, 'Время цикла, 85-й перцентиль, ч', report.cycleTime.p85Hours],
    ['Сводка', report.from, 'Lead time, медиана, ч', report.leadTime.medianHours],
    ['Сводка', report.from, 'Lead time, 85-й перцентиль, ч', report.leadTime.p85Hours],
    ...report.throughput.weekly.map((week): CsvRow => [
      'Закрыто за неделю',
      week.weekStart,
      'Карточек',
      week.completed,
    ]),
    ...report.cumulativeFlow.series.flatMap((series): CsvRow[] =>
      series.counts.map((count, index): CsvRow => [
        'Накопительный поток',
        report.cumulativeFlow.dates[index] ?? '',
        columnNames.get(series.columnId) ?? series.columnId,
        count,
      ]),
    ),
    ...report.wipByColumn.map((item): CsvRow => [
      'WIP по колонкам',
      columnNames.get(item.columnId) ?? item.columnId,
      'Карточек',
      item.count,
    ]),
  ];
  for (const row of buildAssigneeRows(report)) {
    rows.push(
      ['По исполнителям', row.name, 'Закрыто', row.completed],
      ['По исполнителям', row.name, 'Время цикла, медиана, ч', row.medianCycleTimeHours],
      ['По исполнителям', row.name, 'В работе', row.inProgress],
    );
  }
  return rows;
}

export function reportCsvFileName(report: FlowReport): string {
  return `analytics_${report.from}_${report.to}.csv`;
}
