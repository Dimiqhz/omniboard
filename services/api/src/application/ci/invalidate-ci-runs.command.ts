import type { ICommand } from '@nestjs/cqrs';

export class InvalidateCiRunsCommand implements ICommand {
  constructor(readonly connectionId: string) {}
}
