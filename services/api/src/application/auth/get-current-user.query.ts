import type { IQuery } from '@nestjs/cqrs';

export class GetCurrentUserQuery implements IQuery {
  constructor(readonly userId: string) {}
}
