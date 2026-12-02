import { Inject, Logger } from '@nestjs/common';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import {
  ConnectedSocket,
  MessageBody,
  type OnGatewayConnection,
  type OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import {
  type Card,
  type CanvasChangeset,
  CURSOR_TTL_MS,
  type ClientIntentName,
  type ClientIntents,
  clientIntentSchemas,
  type IntentAck,
  type MoveCardRequest,
  type PresenceParticipant,
  REALTIME_SCHEMA_VERSION,
  type Room,
  type ServerEvents,
} from '@omniboard/contracts';
import {
  ACCESS_TOKEN_VERIFIER,
  type AccessTokenVerifier,
} from '../../application/auth/access-token-verifier.port.js';
import { AuthorizeAction } from '../../application/authorization/authorize-action.js';
import { ApplyCanvasOperationCommand } from '../../application/canvases/apply-canvas-operation.command.js';
import { MoveCardCommand } from '../../application/cards/move-card.command.js';
import { CLOCK, type Clock } from '../../application/clock.port.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { ChatIntents } from './chat-intents.js';
import { CanvasOperationRateLimit } from './canvas-operation-rate-limit.js';
import { CursorThrottle } from './cursor-throttle.js';
import { emitServerEvent } from './emit-server-event.js';
import { createHandshakeMiddleware } from './handshake-auth.js';
import { ackFromError, failAck, okAck } from './intent-ack.js';
import { listParticipants, participantOf } from './presence.js';
import { readAccessOf } from './room-access.js';
import {
  CURSOR_MEMBERSHIP_FRESH_MS,
  MAX_ROOMS_PER_SOCKET,
  SUBSCRIPTION_RECHECK_INTERVAL_MS,
} from './realtime-limits.js';
import { startSessionWatch } from './session-watch.js';
import {
  joinedRooms,
  type RealtimeServer,
  type RealtimeSocket,
  roomName,
  userRoomName,
} from './socket-data.js';

const v = REALTIME_SCHEMA_VERSION;

const logger = new Logger('RealtimeSession');

type CursorIntent = ClientIntents['cursor.move'];
type SelectionIntent = ClientIntents['selection.change'];
interface RoomCheck {
  readonly atMs: number;
  readonly result: Promise<void>;
}

type SessionClosedCode = ServerEvents['session.closed']['code'];

function moveRequestOf(intent: ClientIntents['card.move']): MoveCardRequest {
  const { toColumnId, expectedVersion, afterCardId, beforeCardId } = intent;
  return {
    toColumnId,
    expectedVersion,
    ...(afterCardId === undefined ? {} : { afterCardId }),
    ...(beforeCardId === undefined ? {} : { beforeCardId }),
  };
}

/**
 * The Socket.IO entry point: authenticates at handshake and rechecks token expiry, membership and
 * permission on every intent. A failed intent is acked with a contract error code, never exception
 * text; timers close the connection on token expiry or lost room access.
 */
@WebSocketGateway()
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection {
  @WebSocketServer()
  readonly server!: RealtimeServer;

  private readonly cursors = new WeakMap<RealtimeSocket, CursorThrottle<CursorIntent>>();

  private readonly selections = new WeakMap<
    RealtimeSocket,
    Map<string, CursorThrottle<SelectionIntent>>
  >();

  private readonly operationLimits = new WeakMap<RealtimeSocket, CanvasOperationRateLimit>();

  /**
   * The latest readability check of each room of a connection. Intents arriving during a check
   * await the same promise, so they continue in the order sent.
   */
  private readonly verifiedRooms = new WeakMap<RealtimeSocket, Map<string, RoomCheck>>();

  constructor(
    @Inject(ACCESS_TOKEN_VERIFIER) private readonly accessTokens: AccessTokenVerifier,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(SUBSCRIPTION_RECHECK_INTERVAL_MS) private readonly recheckIntervalMs: number,
    private readonly authorize: AuthorizeAction,
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
    private readonly chat: ChatIntents,
  ) {}

  afterInit(server: RealtimeServer): void {
    const authenticate = createHandshakeMiddleware(this.accessTokens, this.queries);
    server.use((socket, next) => {
      void authenticate(socket, next);
    });
  }

  handleConnection(socket: RealtimeSocket): void {
    void Promise.resolve(socket.join(userRoomName(socket.data.userId))).catch((error: unknown) => {
      logger.error({
        event: 'realtime_user_room_failed',
        errorClass: error instanceof Error ? error.constructor.name : typeof error,
      });
    });
    const stopWatch = startSessionWatch({
      expiresAtMs: socket.data.tokenExpiresAtMs,
      recheckIntervalMs: this.recheckIntervalMs,
      nowMs: () => this.clock.now().getTime(),
      onExpired: () => {
        this.closeSession(socket, 'unauthorized');
      },
      onRecheck: () => this.dropUnreadableRooms(socket),
    });
    socket.on('disconnecting', () => {
      stopWatch();
      this.cursors.get(socket)?.dispose();
      for (const room of joinedRooms(socket)) this.announceLeft(socket, room);
    });
  }

  @SubscribeMessage('room.join')
  joinRoom(@ConnectedSocket() socket: RealtimeSocket, @MessageBody() body: unknown) {
    return this.handleIntent(socket, 'room.join', body, (intent) => this.join(socket, intent.room));
  }

  @SubscribeMessage('room.leave')
  leaveRoom(@ConnectedSocket() socket: RealtimeSocket, @MessageBody() body: unknown) {
    return this.handleIntent(socket, 'room.leave', body, async ({ room }) => {
      if (socket.rooms.has(roomName(room))) {
        await socket.leave(roomName(room));
        if (room.kind === 'chat') this.chat.forgetChannel(socket, room.id);
        this.announceLeft(socket, room);
      }
      return okAck();
    });
  }

  @SubscribeMessage('card.move')
  moveCard(@ConnectedSocket() socket: RealtimeSocket, @MessageBody() body: unknown) {
    return this.handleIntent(socket, 'card.move', body, async (intent) => {
      const { boardId, cardId } = intent;
      if (!socket.rooms.has(roomName({ kind: 'board', id: boardId }))) return failAck('forbidden');
      await this.authorize.execute(
        socket.data.userId,
        { kind: 'board', id: boardId },
        'board:update',
      );
      const card = await this.commands.execute<MoveCardCommand, Card>(
        new MoveCardCommand(boardId, cardId, moveRequestOf(intent), socket.data.userId),
      );
      return okAck(card);
    });
  }

  @SubscribeMessage('cursor.move')
  moveCursor(@ConnectedSocket() socket: RealtimeSocket, @MessageBody() body: unknown) {
    return this.handleIntent(socket, 'cursor.move', body, async (intent) => {
      if (!socket.rooms.has(roomName(intent.room))) return failAck('forbidden');
      if (intent.room.kind === 'chat') return failAck('room_unavailable');
      await this.requireReadableRoom(socket, intent.room);
      this.cursorThrottleOf(socket).submit(intent);
      return okAck();
    });
  }

  @SubscribeMessage('chat.send')
  sendChatMessage(@ConnectedSocket() socket: RealtimeSocket, @MessageBody() body: unknown) {
    return this.handleIntent(socket, 'chat.send', body, (intent) => this.chat.send(socket, intent));
  }

  @SubscribeMessage('chat.typing')
  chatTyping(@ConnectedSocket() socket: RealtimeSocket, @MessageBody() body: unknown) {
    return this.handleIntent(socket, 'chat.typing', body, (intent) =>
      this.chat.typing(socket, intent),
    );
  }

  @SubscribeMessage('canvas.operation')
  applyCanvasOperation(@ConnectedSocket() socket: RealtimeSocket, @MessageBody() body: unknown) {
    return this.handleIntent(socket, 'canvas.operation', body, async ({ canvasId, operation }) => {
      if (!socket.rooms.has(roomName({ kind: 'canvas', id: canvasId }))) {
        return failAck('forbidden');
      }
      if (!this.operationLimitOf(socket).tryAcquire(this.clock.now().getTime())) {
        return failAck('rate_limited');
      }
      await this.authorize.execute(
        socket.data.userId,
        { kind: 'canvas', id: canvasId },
        'canvas:update',
      );
      const changeset = await this.commands.execute<ApplyCanvasOperationCommand, CanvasChangeset>(
        new ApplyCanvasOperationCommand(canvasId, operation, socket.data.userId),
      );
      return okAck({ revision: changeset.revision });
    });
  }

  @SubscribeMessage('selection.change')
  changeSelection(@ConnectedSocket() socket: RealtimeSocket, @MessageBody() body: unknown) {
    return this.handleIntent(socket, 'selection.change', body, async (intent) => {
      if (intent.room.kind !== 'canvas') return failAck('room_unavailable');
      if (!socket.rooms.has(roomName(intent.room))) return failAck('forbidden');
      await this.requireReadableRoom(socket, intent.room);
      this.selectionThrottleOf(socket, intent.room).submit(intent);
      return okAck();
    });
  }

  private async handleIntent<Name extends ClientIntentName>(
    socket: RealtimeSocket,
    name: Name,
    body: unknown,
    run: (intent: ClientIntents[Name]) => IntentAck | Promise<IntentAck>,
  ): Promise<IntentAck> {
    if (this.clock.now().getTime() >= socket.data.tokenExpiresAtMs) {
      this.closeSession(socket, 'unauthorized');
      return failAck('unauthorized');
    }
    const parsed = clientIntentSchemas[name].safeParse(body);
    if (!parsed.success) return failAck('invalid_payload');
    try {
      return await run(parsed.data as ClientIntents[Name]);
    } catch (error) {
      if (error instanceof ForbiddenError) await this.dropUnreadableRooms(socket);
      return ackFromError(error, name);
    }
  }

  /** Tells the client why, then closes after the ack of the current intent has been sent. */
  private closeSession(socket: RealtimeSocket, code: SessionClosedCode): void {
    emitServerEvent(socket, 'session.closed', { v, code });
    setImmediate(() => socket.disconnect(true));
  }

  /** Throws `ForbiddenError` unless the user may still read the board of `room`. */
  private requireReadableRoom(socket: RealtimeSocket, room: Room): Promise<void> {
    const access = readAccessOf(room);
    if (access === undefined) return Promise.reject(new ForbiddenError('Room is not readable.'));
    const checks = this.verifiedRooms.get(socket) ?? new Map<string, RoomCheck>();
    this.verifiedRooms.set(socket, checks);
    const name = roomName(room);
    const nowMs = this.clock.now().getTime();
    const latest = checks.get(name);
    if (latest !== undefined && nowMs - latest.atMs < CURSOR_MEMBERSHIP_FRESH_MS) {
      return latest.result;
    }
    const result = this.authorize.execute(socket.data.userId, access.resource, access.permission);
    checks.set(name, { atMs: nowMs, result });
    result.catch(() => {
      if (checks.get(name)?.result === result) checks.delete(name);
    });
    return result;
  }

  /**
   * Leaves every room the user can no longer read and, if there was any, closes the connection with
   * `forbidden`.
   */
  private async dropUnreadableRooms(socket: RealtimeSocket): Promise<void> {
    let hasLostRoom = false;
    for (const room of joinedRooms(socket)) {
      const access = readAccessOf(room);
      if (access === undefined) continue;
      try {
        await this.authorize.execute(socket.data.userId, access.resource, access.permission);
      } catch (error) {
        if (!(error instanceof ForbiddenError)) {
          logger.error({
            event: 'realtime_recheck_failed',
            errorClass: error instanceof Error ? error.constructor.name : typeof error,
          });
          continue;
        }
        hasLostRoom = true;
        await socket.leave(roomName(room));
        if (room.kind === 'chat') this.chat.forgetChannel(socket, room.id);
        this.verifiedRooms.get(socket)?.delete(roomName(room));
        this.announceLeft(socket, room);
      }
    }
    if (hasLostRoom) this.closeSession(socket, 'forbidden');
  }

  private async join(socket: RealtimeSocket, room: Room): Promise<IntentAck> {
    const access = readAccessOf(room);
    if (access === undefined) return failAck('room_unavailable');
    try {
      await this.authorize.execute(socket.data.userId, access.resource, access.permission);
    } catch (error) {
      if (room.kind === 'chat' && error instanceof ForbiddenError) {
        return failAck('room_unavailable');
      }
      throw error;
    }
    const name = roomName(room);
    const alreadyJoined = socket.rooms.has(name);
    if (!alreadyJoined && joinedRooms(socket).length >= MAX_ROOMS_PER_SOCKET) {
      return failAck('rate_limited');
    }
    await socket.join(name);
    const participants = await this.participantsOrLeave(socket, room, alreadyJoined);
    if (!alreadyJoined) {
      const participant = participantOf(socket.id, socket.data);
      emitServerEvent(socket.to(name), 'presence.joined', { v, room, participant });
    }
    return okAck({ v, room, participants });
  }

  /**
   * Undoes a join whose participant snapshot cannot be built, since the client is told it failed.
   */
  private async participantsOrLeave(
    socket: RealtimeSocket,
    room: Room,
    alreadyJoined: boolean,
  ): Promise<PresenceParticipant[]> {
    try {
      return await listParticipants(this.server, room);
    } catch (error) {
      if (!alreadyJoined) await socket.leave(roomName(room));
      throw error;
    }
  }

  private announceLeft(socket: RealtimeSocket, room: Room): void {
    this.clearSelection(socket, room);
    emitServerEvent(socket.to(roomName(room)), 'presence.left', {
      v,
      room,
      connectionId: socket.id,
    });
  }

  private operationLimitOf(socket: RealtimeSocket): CanvasOperationRateLimit {
    let limit = this.operationLimits.get(socket);
    if (limit === undefined) {
      limit = new CanvasOperationRateLimit();
      this.operationLimits.set(socket, limit);
    }
    return limit;
  }

  private selectionThrottleOf(socket: RealtimeSocket, room: Room): CursorThrottle<SelectionIntent> {
    const throttles =
      this.selections.get(socket) ?? new Map<string, CursorThrottle<SelectionIntent>>();
    this.selections.set(socket, throttles);
    let throttle = throttles.get(roomName(room));
    if (throttle === undefined) {
      throttle = new CursorThrottle<SelectionIntent>(({ nodeIds }) => {
        emitServerEvent(socket.to(roomName(room)), 'selection.changed', {
          v,
          room,
          connectionId: socket.id,
          nodeIds,
        });
      });
      throttles.set(roomName(room), throttle);
    }
    return throttle;
  }

  private clearSelection(socket: RealtimeSocket, room: Room): void {
    const throttles = this.selections.get(socket);
    const throttle = throttles?.get(roomName(room));
    if (throttles === undefined || throttle === undefined) return;
    throttle.dispose();
    throttles.delete(roomName(room));
    emitServerEvent(socket.to(roomName(room)), 'selection.changed', {
      v,
      room,
      connectionId: socket.id,
      nodeIds: [],
    });
  }

  private cursorThrottleOf(socket: RealtimeSocket): CursorThrottle<CursorIntent> {
    let throttle = this.cursors.get(socket);
    if (throttle === undefined) {
      throttle = new CursorThrottle<CursorIntent>(({ room, x, y }) => {
        emitServerEvent(socket.to(roomName(room)), 'cursor.moved', {
          v,
          room,
          connectionId: socket.id,
          x,
          y,
          cursorTtlMs: CURSOR_TTL_MS,
        });
      });
      this.cursors.set(socket, throttle);
    }
    return throttle;
  }
}
