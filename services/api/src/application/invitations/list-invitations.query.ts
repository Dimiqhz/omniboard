import type { IQuery } from '@nestjs/cqrs';

export class ListInvitationsQuery implements IQuery {
  constructor(readonly organizationId: string) {}
}
