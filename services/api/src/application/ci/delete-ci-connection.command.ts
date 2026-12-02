import type { ICommand } from '@nestjs/cqrs';

export class DeleteCiConnectionCommand implements ICommand {
  constructor(readonly projectId: string) {}
}
