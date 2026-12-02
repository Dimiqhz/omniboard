import type { ICommand } from '@nestjs/cqrs';
import type { PlanChangeRequest } from '@omniboard/contracts';

export class ChangePlanCommand implements ICommand {
  constructor(
    readonly organizationId: string,
    readonly request: PlanChangeRequest,
  ) {}
}
