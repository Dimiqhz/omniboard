import type {
  CardFlowSource,
  FlowData,
  FlowDataRequest,
} from '../analytics/card-flow-source.port.js';
import type { FlowCard, FlowColumn, FlowEvent } from '../../domain/analytics/flow-types.js';

/**
 * In-memory `CardFlowSource` that may return a superset of what the real source reads, cut at
 * `maxEvents + 1` like it.
 */
export class InMemoryCardFlowSource implements CardFlowSource {
  /** Project id → organization id and the columns of its boards. */
  readonly projects = new Map<string, { organizationId: string; columns: FlowColumn[] }>();
  readonly cards: FlowCard[] = [];
  readonly events: FlowEvent[] = [];
  /** `organizationId:roleId` → user ids. */
  readonly teams = new Map<string, string[]>();
  readonly displayNames = new Map<string, string>();
  readonly requests: FlowDataRequest[] = [];

  findProjectColumns(
    organizationId: string,
    projectId: string,
  ): Promise<readonly FlowColumn[] | null> {
    const project = this.projects.get(projectId);
    const owned = project?.organizationId === organizationId;
    return Promise.resolve(owned ? project.columns : null);
  }

  findFlowData(request: FlowDataRequest): Promise<FlowData> {
    this.requests.push(request);
    const boardIds = new Set(request.boardIds);
    const cards = this.cards.filter(
      (card) =>
        boardIds.has(card.boardId) &&
        card.createdAt < request.endsAt &&
        (card.archivedAt === null || card.archivedAt >= request.startsAt),
    );
    const cardIds = new Set(cards.map((card) => card.id));
    const events = this.events.filter(
      (event) => cardIds.has(event.cardId) && event.occurredAt < request.endsAt,
    );
    const limit = request.maxEvents + 1;
    return Promise.resolve({ cards: cards.slice(0, limit), events: events.slice(0, limit) });
  }

  findTeamMemberIds(organizationId: string, roleId: string): Promise<readonly string[]> {
    return Promise.resolve(this.teams.get(`${organizationId}:${roleId}`) ?? []);
  }

  findDisplayNames(
    _organizationId: string,
    userIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>> {
    const names = new Map<string, string>();
    for (const id of userIds) {
      const name = this.displayNames.get(id);
      if (name !== undefined) names.set(id, name);
    }
    return Promise.resolve(names);
  }
}
