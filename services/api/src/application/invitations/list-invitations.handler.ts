import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { InvitationList } from '@omniboard/contracts';
import { CLOCK, type Clock } from '../clock.port.js';
import { INVITATION_DIRECTORY, type InvitationDirectory } from './invitation-directory.port.js';
import { ListInvitationsQuery } from './list-invitations.query.js';

@QueryHandler(ListInvitationsQuery)
export class ListInvitationsHandler implements IQueryHandler<ListInvitationsQuery, InvitationList> {
  constructor(
    @Inject(INVITATION_DIRECTORY) private readonly directory: InvitationDirectory,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async execute(query: ListInvitationsQuery): Promise<InvitationList> {
    const items = await this.directory.listPending(query.organizationId, this.clock.now());
    return { items: [...items] };
  }
}
