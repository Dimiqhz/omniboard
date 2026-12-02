import type { FlowCard, FlowColumn, FlowEvent } from '../../domain/analytics/flow-types.js';

/**
 * Maximum number of card events (and cards) one report may read; exceeding it raises
 * `AnalyticsRangeTooLargeError`.
 */
export const MAX_FLOW_EVENTS = 50_000;

export interface FlowDataRequest {
  /** Non-archived boards of the project. */
  readonly boardIds: readonly string[];
  /** The first column of each of those boards. */
  readonly firstColumnIds: readonly string[];
  /** Start of the period `[startsAt, endsAt)`. */
  readonly startsAt: Date;
  readonly endsAt: Date;
  /**
   * The source reads at most `maxEvents + 1` events and as many cards; exceeding `maxEvents` means
   * too many.
   */
  readonly maxEvents: number;
}

/** Input data for the metrics of a period. */
export interface FlowData {
  /**
   * Cards that existed during the period (created before its end, not archived before its start).
   */
  readonly cards: readonly FlowCard[];
  /**
   * Created and moved events of those cards before the period end: all events inside the period,
   * and before it the creation, the first move out of the first column and the last move.
   */
  readonly events: readonly FlowEvent[];
}

/** Reads card history for analytics from `card_events` and the current columns and cards. */
export interface CardFlowSource {
  /**
   * Non-archived columns of the project's non-archived boards, boards in creation order and columns
   * by rank; `null` when the project does not exist or is not in the organization.
   */
  findProjectColumns(
    organizationId: string,
    projectId: string,
  ): Promise<readonly FlowColumn[] | null>;

  findFlowData(request: FlowDataRequest): Promise<FlowData>;

  /** Organization users holding the custom role; none for a role of another organization. */
  findTeamMemberIds(organizationId: string, roleId: string): Promise<readonly string[]>;

  /** Display names of those `userIds` that are members of the organization. */
  findDisplayNames(
    organizationId: string,
    userIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>>;
}

export const CARD_FLOW_SOURCE = Symbol('CARD_FLOW_SOURCE');
