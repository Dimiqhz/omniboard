import type { IQuery } from '@nestjs/cqrs';

export class GetCurrentUserProfileQuery implements IQuery {
  constructor(readonly userId: string) {}
}
