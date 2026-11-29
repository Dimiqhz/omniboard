import { Inject, Logger } from '@nestjs/common';
import { EventsHandler, type IEventHandler, QueryBus } from '@nestjs/cqrs';
import {
  type Card,
  REALTIME_SCHEMA_VERSION,
  type ServerEventName,
  type ServerEvents,
} from '@omniboard/contracts';
import { GetCardQuery } from '../../application/cards/get-card.query.js';
import { BoardDeleted } from '../../domain/board/board-deleted.event.js';
import { BoardRenamed } from '../../domain/board/board-renamed.event.js';
import { CardCreated } from '../../domain/card/card-created.event.js';
import { CardDeleted } from '../../domain/card/card-deleted.event.js';
import { CardMoved } from '../../domain/card/card-moved.event.js';
import { CardUpdated } from '../../domain/card/card-updated.event.js';
import { ColumnCreated } from '../../domain/column/column-created.event.js';
import { ColumnDeleted } from '../../domain/column/column-deleted.event.js';
import { ColumnUpdated } from '../../domain/column/column-updated.event.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { type EventTarget, emitServerEvent } from './emit-server-event.js';
import { RealtimeGateway } from './realtime.gateway.js';
import { roomName } from './socket-data.js';

const v = REALTIME_SCHEMA_VERSION;

/** The part of the gateway the broadcaster needs: the server it sends through. */
export interface RoomBroadcaster {
  readonly server: { to(room: string): EventTarget };
}

type BoardEvent =
  | BoardDeleted
  | BoardRenamed
  | CardCreated
  | CardDeleted
  | CardMoved
  | CardUpdated
  | ColumnCreated
  | ColumnDeleted
  | ColumnUpdated;

interface Message<Name extends ServerEventName = ServerEventName> {
  readonly name: Name;
  readonly payload: ServerEvents[Name];
}

function message<Name extends ServerEventName>(
  name: Name,
  payload: ServerEvents[Name],
): Message<Name> {
  return { name, payload };
}

type EventClass<Event> = abstract new (...args: never[]) => Event;

/** Defines one table row: events of this class become the message the builder makes. */
function signalOf<Event extends BoardEvent>(
  type: EventClass<Event>,
  build: (event: Event) => Message,
): (event: BoardEvent) => Message | undefined {
  return (event) => (event instanceof type ? build(event) : undefined);
}

const SIGNAL_BUILDERS = [
  signalOf(CardCreated, ({ boardId, cardId }) => message('card.created', { v, boardId, cardId })),
  signalOf(CardUpdated, ({ boardId, cardId }) => message('card.updated', { v, boardId, cardId })),
  signalOf(CardDeleted, ({ boardId, cardId }) => message('card.deleted', { v, boardId, cardId })),
  signalOf(ColumnCreated, ({ boardId, columnId }) =>
    message('column.created', { v, boardId, columnId }),
  ),
  signalOf(ColumnUpdated, ({ boardId, columnId }) =>
    message('column.updated', { v, boardId, columnId }),
  ),
  signalOf(ColumnDeleted, ({ boardId, columnId }) =>
    message('column.deleted', { v, boardId, columnId }),
  ),
  signalOf(BoardRenamed, ({ boardId }) => message('board.renamed', { v, boardId })),
  signalOf(BoardDeleted, ({ boardId }) => message('board.deleted', { v, boardId })),
];

/**
 * Sends board domain events to everyone in the board's room. Only `card.moved` carries data; the
 * others name the entity as a signal to reread the board.
 */
@EventsHandler(
  BoardDeleted,
  BoardRenamed,
  CardCreated,
  CardDeleted,
  CardMoved,
  CardUpdated,
  ColumnCreated,
  ColumnDeleted,
  ColumnUpdated,
)
export class RealtimeEventBroadcaster implements IEventHandler<BoardEvent> {
  private readonly logger = new Logger(RealtimeEventBroadcaster.name);

  constructor(
    @Inject(RealtimeGateway) private readonly gateway: RoomBroadcaster,
    @Inject(QueryBus) private readonly queries: Pick<QueryBus, 'execute'>,
  ) {}

  async handle(event: BoardEvent): Promise<void> {
    try {
      const outgoing = await this.toMessage(event);
      if (outgoing === undefined) return;
      const room = roomName({ kind: 'board', id: event.boardId });
      emitServerEvent(this.gateway.server.to(room), outgoing.name, outgoing.payload);
    } catch (error) {
      this.logger.error({
        event: 'realtime_broadcast_failed',
        domainEvent: event.constructor.name,
        errorClass: error instanceof Error ? error.constructor.name : typeof error,
      });
    }
  }

  private async toMessage(event: BoardEvent): Promise<Message | undefined> {
    if (event instanceof CardMoved) return this.movedMessage(event);
    for (const build of SIGNAL_BUILDERS) {
      const signal = build(event);
      if (signal !== undefined) return signal;
    }
    return undefined;
  }

  /**
   * Reads the card after the move, so that the event carries the position stored in the database.
   */
  private async movedMessage(event: CardMoved): Promise<Message | undefined> {
    try {
      const card = await this.queries.execute<GetCardQuery, Card>(
        new GetCardQuery(event.boardId, event.cardId),
      );
      return message('card.moved', { v, boardId: event.boardId, card });
    } catch (error) {
      if (error instanceof NotFoundError) return undefined;
      throw error;
    }
  }
}
