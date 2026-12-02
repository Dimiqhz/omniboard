import type { ICommand } from '@nestjs/cqrs';
import type { PutCiConnectionRequest } from '@omniboard/contracts';

export class PutCiConnectionCommand implements ICommand {
  constructor(
    readonly projectId: string,
    readonly request: PutCiConnectionRequest,
  ) {}
}
