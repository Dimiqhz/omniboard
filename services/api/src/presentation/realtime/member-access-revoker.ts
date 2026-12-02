import { Inject, Logger } from '@nestjs/common';
import { EventsHandler, type IEventHandler } from '@nestjs/cqrs';
import { REALTIME_SCHEMA_VERSION } from '@omniboard/contracts';
import { AuthorizeAction } from '../../application/authorization/authorize-action.js';
import { MemberAccessChanged } from '../../domain/access/member-access-changed.event.js';
import { ForbiddenError } from '../../domain/errors/forbidden.error.js';
import { type EventTarget, emitServerEvent } from './emit-server-event.js';
import { RealtimeGateway } from './realtime.gateway.js';
import { readAccessOf } from './room-access.js';
import { joinedRooms, type SocketData, userRoomName } from './socket-data.js';

const v = REALTIME_SCHEMA_VERSION;

/** The subset of a connection returned by `fetchSockets()`, whether on this instance or another. */
export interface UserConnection {
  readonly id: string;
  readonly rooms: ReadonlySet<string>;
  readonly data: SocketData;
  disconnect(close?: boolean): unknown;
}

interface ConnectionLookup {
  in(room: string): { fetchSockets(): Promise<UserConnection[]> };
}

/** The part of the gateway the revoker needs to reach a user's connections. */
export interface UserConnectionServer extends ConnectionLookup {
  /** Only the connections held by this instance, without asking other instances. */
  readonly local: ConnectionLookup;
  to(room: string): EventTarget;
}

/**
 * Rechecks open connections against the database as soon as a member's access changes; one holding
 * a room it can no longer read gets `session.closed` (`forbidden`) and is closed. Intents are
 * authorized separately on arrival.
 */
@EventsHandler(MemberAccessChanged)
export class MemberAccessRevoker implements IEventHandler<MemberAccessChanged> {
  private readonly logger = new Logger(MemberAccessRevoker.name);

  constructor(
    @Inject(RealtimeGateway) private readonly gateway: { readonly server: UserConnectionServer },
    private readonly authorize: AuthorizeAction,
  ) {}

  async handle(event: MemberAccessChanged): Promise<void> {
    const { server } = this.gateway;
    const room = userRoomName(event.userId);
    const handled = new Set<string>();
    try {
      await this.revokeLost(await server.local.in(room).fetchSockets(), handled);
      await this.revokeLost(await server.in(room).fetchSockets(), handled);
    } catch (error) {
      this.logger.error({
        event: 'realtime_revoke_failed',
        errorClass: error instanceof Error ? error.constructor.name : typeof error,
      });
    }
  }

  /** Closes connections that hold a room they lost; `handled` prevents closing one twice. */
  private async revokeLost(
    connections: readonly UserConnection[],
    handled: Set<string>,
  ): Promise<void> {
    for (const connection of connections) {
      if (handled.has(connection.id)) continue;
      handled.add(connection.id);
      if (await this.hasLostRoom(connection)) {
        emitServerEvent(this.gateway.server.to(connection.id), 'session.closed', {
          v,
          code: 'forbidden',
        });
        connection.disconnect(true);
      }
    }
  }

  private async hasLostRoom(connection: UserConnection): Promise<boolean> {
    for (const room of joinedRooms(connection)) {
      const access = readAccessOf(room);
      if (access === undefined) continue;
      try {
        await this.authorize.execute(connection.data.userId, access.resource, access.permission);
      } catch (error) {
        if (error instanceof ForbiddenError) return true;
        throw error;
      }
    }
    return false;
  }
}
