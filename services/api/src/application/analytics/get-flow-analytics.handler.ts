import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { FlowReport } from '@omniboard/contracts';
import { buildFlowReport, stagesByBoard } from '../../domain/analytics/build-flow-report.js';
import { flowPeriod } from '../../domain/analytics/flow-period.js';
import type { FlowCard } from '../../domain/analytics/flow-types.js';
import { AnalyticsRangeTooLargeError } from '../../domain/errors/analytics-range-too-large.error.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { CARD_FLOW_SOURCE, MAX_FLOW_EVENTS, type CardFlowSource } from './card-flow-source.port.js';
import { GetFlowAnalyticsQuery } from './get-flow-analytics.query.js';

@QueryHandler(GetFlowAnalyticsQuery)
export class GetFlowAnalyticsHandler implements IQueryHandler<GetFlowAnalyticsQuery, FlowReport> {
  constructor(@Inject(CARD_FLOW_SOURCE) private readonly source: CardFlowSource) {}

  async execute({ organizationId, request }: GetFlowAnalyticsQuery): Promise<FlowReport> {
    const columns = await this.source.findProjectColumns(organizationId, request.projectId);
    if (columns === null) throw new ForbiddenError('Action is not permitted.');

    const period = flowPeriod(request.from, request.to);
    const stages = [...stagesByBoard(columns).values()];
    const data = await this.source.findFlowData({
      boardIds: stages.map((stage) => stage.boardId),
      firstColumnIds: stages.map((stage) => stage.firstColumnId),
      startsAt: period.startsAt,
      endsAt: period.endsAt,
      maxEvents: MAX_FLOW_EVENTS,
    });
    if (data.events.length > MAX_FLOW_EVENTS || data.cards.length > MAX_FLOW_EVENTS) {
      throw new AnalyticsRangeTooLargeError(MAX_FLOW_EVENTS);
    }

    const cards = await this.inTeam(organizationId, request.roleId, data.cards);
    const assigneeIds = [
      ...new Set(cards.flatMap((card) => (card.assigneeId === null ? [] : [card.assigneeId]))),
    ];
    const displayNames =
      assigneeIds.length === 0
        ? new Map<string, string>()
        : await this.source.findDisplayNames(organizationId, assigneeIds);
    return buildFlowReport({ period, columns, cards, events: data.events, displayNames });
  }

  /** With a role, only cards of members holding it count; without one, every card counts. */
  private async inTeam(
    organizationId: string,
    roleId: string | undefined,
    cards: readonly FlowCard[],
  ): Promise<readonly FlowCard[]> {
    if (roleId === undefined) return cards;
    const team = new Set(await this.source.findTeamMemberIds(organizationId, roleId));
    return cards.filter((card) => card.assigneeId !== null && team.has(card.assigneeId));
  }
}
