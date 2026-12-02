import { Inject } from '@nestjs/common';
import { type ICommandHandler, CommandHandler } from '@nestjs/cqrs';
import { CI_RUNS_INVALIDATOR, type CiRunsInvalidator } from './ci-runs-invalidator.port.js';
import { InvalidateCiRunsCommand } from './invalidate-ci-runs.command.js';

/**
 * Handles an authenticated provider webhook, so the next pipelines read queries the provider again.
 */
@CommandHandler(InvalidateCiRunsCommand)
export class InvalidateCiRunsHandler implements ICommandHandler<InvalidateCiRunsCommand, void> {
  constructor(@Inject(CI_RUNS_INVALIDATOR) private readonly invalidator: CiRunsInvalidator) {}

  execute(command: InvalidateCiRunsCommand): Promise<void> {
    return this.invalidator.invalidate(command.connectionId);
  }
}
