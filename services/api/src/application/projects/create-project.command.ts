import type { ICommand } from '@nestjs/cqrs';

export class CreateProjectCommand implements ICommand {
  constructor(
    readonly principalId: string,
    readonly organizationId: string | undefined,
    readonly name: string,
    readonly key: string,
  ) {}
}
