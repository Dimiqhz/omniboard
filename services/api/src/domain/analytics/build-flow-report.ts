import type { FlowReport } from '@omniboard/contracts';
import { boardStages } from './board-stages.js';
import { projectCardFlow, type CardFlow } from './card-flow.js';
import {
  byAssignee,
  cumulativeFlow,
  cycleTime,
  leadTime,
  throughput,
  wipByColumn,
} from './flow-metrics.js';
import type { FlowPeriod } from './flow-period.js';
import type { BoardStages, FlowCard, FlowColumn, FlowEvent } from './flow-types.js';

export interface FlowReportInput {
  readonly period: FlowPeriod;
  /** Non-archived columns of the project's boards; the report keeps their order. */
  readonly columns: readonly FlowColumn[];
  readonly cards: readonly FlowCard[];
  /** Created and moved events of the cards; events of other cards are ignored. */
  readonly events: readonly FlowEvent[];
  /** Display names of assignees who are still members; a missing id is shown without a name. */
  readonly displayNames: ReadonlyMap<string, string>;
}

/** Returns the stages of every board that has columns. */
export function stagesByBoard(columns: readonly FlowColumn[]): ReadonlyMap<string, BoardStages> {
  const stages = new Map<string, BoardStages>();
  for (const boardId of new Set(columns.map((column) => column.boardId))) {
    const found = boardStages(boardId, columns);
    if (found !== undefined) stages.set(boardId, found);
  }
  return stages;
}

function eventsByCard(events: readonly FlowEvent[]): ReadonlyMap<string, readonly FlowEvent[]> {
  const grouped = new Map<string, FlowEvent[]>();
  for (const event of events) {
    const own = grouped.get(event.cardId);
    if (own === undefined) grouped.set(event.cardId, [event]);
    else own.push(event);
  }
  return grouped;
}

/** Cards of boards without columns are left out. */
function projectFlows(input: FlowReportInput): CardFlow[] {
  const stages = stagesByBoard(input.columns);
  const grouped = eventsByCard(input.events);
  return input.cards.flatMap((card) => {
    const boardStagesOfCard = stages.get(card.boardId);
    if (boardStagesOfCard === undefined) return [];
    return [projectCardFlow(card, grouped.get(card.id) ?? [], boardStagesOfCard)];
  });
}

/** Computes all metrics of one project for one period from its columns, cards and card events. */
export function buildFlowReport(input: FlowReportInput): FlowReport {
  const { period, columns, displayNames } = input;
  const flows = projectFlows(input);
  const stages = stagesByBoard(columns);
  const doneColumnIds = new Set([...stages.values()].map((stage) => stage.doneColumnId));
  const series = cumulativeFlow(flows, columns, period);
  return {
    from: period.from,
    to: period.to,
    columns: columns.map((column) => ({
      columnId: column.id,
      boardId: column.boardId,
      name: column.name,
      wipLimit: column.wipLimit,
      isDone: doneColumnIds.has(column.id),
    })),
    throughput: throughput(flows, period),
    leadTime: leadTime(flows, period),
    cycleTime: cycleTime(flows, period),
    cumulativeFlow: {
      dates: [...period.dates],
      series: series.map((entry) => ({ columnId: entry.columnId, counts: [...entry.counts] })),
    },
    wipByColumn: wipByColumn(input.cards, columns),
    byAssignee: byAssignee(flows, period).map((row) => ({
      ...row,
      displayName: row.userId === null ? null : (displayNames.get(row.userId) ?? null),
    })),
  };
}
