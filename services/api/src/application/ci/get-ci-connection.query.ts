import type { IQuery } from '@nestjs/cqrs';

export class GetCiConnectionQuery implements IQuery {
  constructor(readonly projectId: string) {}
}
