import type { DurationStats } from '@omniboard/contracts';
import type { CardFlow } from './card-flow.js';
import { isoDateOf, MS_PER_DAY, type FlowPeriod } from './flow-period.js';
import type { FlowCard, FlowColumn } from './flow-types.js';

const MS_PER_HOUR = 3_600_000;
const HOURS_DECIMALS = 2;
const P85 = 0.85;
const WEEK_DAYS = 7;
const MONDAY_OFFSET = 6;

export interface DailyCount {
  readonly date: string;
  readonly completed: number;
}

export interface WeeklyCount {
  readonly weekStart: string;
  readonly completed: number;
}

export interface ColumnSeries {
  readonly columnId: string;
  readonly counts: readonly number[];
}

export interface ColumnWip {
  readonly columnId: string;
  readonly count: number;
  readonly wipLimit: number | null;
}

export interface AssigneeFlow {
  readonly userId: string | null;
  readonly completed: number;
  readonly medianCycleTimeHours: number | null;
  readonly inProgress: number;
}

function isCompletedIn(
  flow: CardFlow,
  period: FlowPeriod,
): flow is CardFlow & { completedAt: Date } {
  const { completedAt } = flow;
  return completedAt !== null && completedAt >= period.startsAt && completedAt < period.endsAt;
}

function hoursOf(ms: number): number {
  return Number((ms / MS_PER_HOUR).toFixed(HOURS_DECIMALS));
}

function medianOf(sorted: readonly number[]): number {
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  if (sorted.length % 2 === 1) return upper;
  return ((sorted[middle - 1] ?? 0) + upper) / 2;
}

/**
 * Computes statistics in hours from durations in milliseconds; empty input yields `null` values.
 */
function statsOf(durationsMs: readonly number[]): DurationStats {
  if (durationsMs.length === 0) {
    return { count: 0, medianHours: null, p85Hours: null, averageHours: null };
  }
  const sorted = durationsMs.toSorted((left, right) => left - right);
  const rank = Math.max(Math.ceil(P85 * sorted.length) - 1, 0);
  const total = sorted.reduce((sum, value) => sum + value, 0);
  return {
    count: sorted.length,
    medianHours: hoursOf(medianOf(sorted)),
    p85Hours: hoursOf(sorted[rank] ?? 0),
    averageHours: hoursOf(total / sorted.length),
  };
}

function leadTimesMs(flows: readonly CardFlow[], period: FlowPeriod): number[] {
  return flows
    .filter((flow) => isCompletedIn(flow, period))
    .map((flow) => Math.max(flow.completedAt.getTime() - flow.card.createdAt.getTime(), 0));
}

function cycleTimesMs(flows: readonly CardFlow[], period: FlowPeriod): number[] {
  return flows.flatMap((flow) => {
    if (!isCompletedIn(flow, period) || flow.startedAt === null) return [];
    return [Math.max(flow.completedAt.getTime() - flow.startedAt.getTime(), 0)];
  });
}

/** Returns the Monday (UTC) of the week of an ISO date. */
function weekStartOf(date: string): string {
  const day = new Date(`${date}T00:00:00.000Z`);
  const sinceMonday = (day.getUTCDay() + MONDAY_OFFSET) % WEEK_DAYS;
  return isoDateOf(new Date(day.getTime() - sinceMonday * MS_PER_DAY));
}

/**
 * Counts completions per day and per ISO week; the weeks cover the period, but only days within it
 * are counted.
 */
export function throughput(
  flows: readonly CardFlow[],
  period: FlowPeriod,
): { daily: DailyCount[]; weekly: WeeklyCount[] } {
  const perDay = new Map<string, number>(period.dates.map((date) => [date, 0]));
  for (const flow of flows) {
    if (!isCompletedIn(flow, period)) continue;
    const date = isoDateOf(flow.completedAt);
    perDay.set(date, (perDay.get(date) ?? 0) + 1);
  }
  const perWeek = new Map<string, number>();
  for (const [date, completed] of perDay) {
    const weekStart = weekStartOf(date);
    perWeek.set(weekStart, (perWeek.get(weekStart) ?? 0) + completed);
  }
  return {
    daily: [...perDay].map(([date, completed]) => ({ date, completed })),
    weekly: [...perWeek].map(([weekStart, completed]) => ({ weekStart, completed })),
  };
}

/** Time from creation to completion of the cards completed in the period. */
export function leadTime(flows: readonly CardFlow[], period: FlowPeriod): DurationStats {
  return statsOf(leadTimesMs(flows, period));
}

/**
 * Time from start to completion of the cards completed in the period; cards that never started are
 * left out.
 */
export function cycleTime(flows: readonly CardFlow[], period: FlowPeriod): DurationStats {
  return statsOf(cycleTimesMs(flows, period));
}

function isPresentAt(flow: CardFlow, at: Date): boolean {
  const { createdAt, archivedAt } = flow.card;
  return createdAt < at && (archivedAt === null || archivedAt >= at);
}

/**
 * Returns the column the card is in just before `at`, advancing `index` over its time-ordered
 * positions.
 */
function columnBefore(
  flow: CardFlow,
  at: Date,
  index: number,
): { columnId: string | null; index: number } {
  let next = index;
  while (next + 1 < flow.positions.length && (flow.positions[next + 1]?.at ?? at) < at) next += 1;
  const position = flow.positions[next];
  return {
    columnId: position !== undefined && position.at < at ? position.columnId : null,
    index: next,
  };
}

/**
 * Counts cards per column at the end of each day of the period, excluding cards archived by then.
 */
export function cumulativeFlow(
  flows: readonly CardFlow[],
  columns: readonly FlowColumn[],
  period: FlowPeriod,
): ColumnSeries[] {
  const counts = new Map<string, number[]>(
    columns.map((column) => [column.id, period.dates.map(() => 0)]),
  );
  const endsOfDay = period.dates.map(
    (date) => new Date(Date.parse(`${date}T00:00:00.000Z`) + MS_PER_DAY),
  );
  for (const flow of flows) {
    let index = 0;
    endsOfDay.forEach((endOfDay, day) => {
      const found = columnBefore(flow, endOfDay, index);
      index = found.index;
      if (found.columnId === null || !isPresentAt(flow, endOfDay)) return;
      const series = counts.get(found.columnId);
      if (series !== undefined) series[day] = (series[day] ?? 0) + 1;
    });
  }
  return columns.map((column) => ({ columnId: column.id, counts: counts.get(column.id) ?? [] }));
}

/** Counts the non-archived cards currently in each column. */
export function wipByColumn(
  cards: readonly FlowCard[],
  columns: readonly FlowColumn[],
): ColumnWip[] {
  const perColumn = new Map<string, number>(columns.map((column) => [column.id, 0]));
  for (const card of cards) {
    if (card.archivedAt !== null) continue;
    const count = perColumn.get(card.columnId);
    if (count !== undefined) perColumn.set(card.columnId, count + 1);
  }
  return columns.map((column) => ({
    columnId: column.id,
    count: perColumn.get(column.id) ?? 0,
    wipLimit: column.wipLimit,
  }));
}

function isInProgressAt(flow: CardFlow, at: Date): boolean {
  return flow.startedAt !== null && flow.completedAt === null && isPresentAt(flow, at);
}

function compareAssignees(left: AssigneeFlow, right: AssigneeFlow): number {
  if (left.completed !== right.completed) return right.completed - left.completed;
  if (left.inProgress !== right.inProgress) return right.inProgress - left.inProgress;
  if (left.userId === right.userId) return 0;
  if (left.userId === null) return 1;
  if (right.userId === null) return -1;
  return left.userId < right.userId ? -1 : 1;
}

/**
 * Completions and cards in progress per assignee; unassigned cards form one group with `userId:
 * null`.
 */
export function byAssignee(flows: readonly CardFlow[], period: FlowPeriod): AssigneeFlow[] {
  const groups = new Map<string | null, CardFlow[]>();
  for (const flow of flows) {
    const own = groups.get(flow.card.assigneeId);
    if (own === undefined) groups.set(flow.card.assigneeId, [flow]);
    else own.push(flow);
  }
  const result: AssigneeFlow[] = [];
  for (const [userId, own] of groups) {
    const completed = own.filter((flow) => isCompletedIn(flow, period)).length;
    const inProgress = own.filter((flow) => isInProgressAt(flow, period.endsAt)).length;
    if (completed === 0 && inProgress === 0) continue;
    result.push({
      userId,
      completed,
      medianCycleTimeHours: statsOf(cycleTimesMs(own, period)).medianHours,
      inProgress,
    });
  }
  return result.toSorted(compareAssignees);
}
