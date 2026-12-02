import { Inject } from '@nestjs/common';
import { type ICommandHandler, CommandHandler } from '@nestjs/cqrs';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import {
  CI_CONNECTION_REPOSITORY,
  type CiConnectionRepository,
} from './ci-connection-repository.port.js';
import { CI_RUNS_INVALIDATOR, type CiRunsInvalidator } from './ci-runs-invalidator.port.js';
import { DeleteCiConnectionCommand } from './delete-ci-connection.command.js';

@CommandHandler(DeleteCiConnectionCommand)
export class DeleteCiConnectionHandler implements ICommandHandler<DeleteCiConnectionCommand, void> {
  constructor(
    @Inject(CI_CONNECTION_REPOSITORY) private readonly connections: CiConnectionRepository,
    @Inject(CI_RUNS_INVALIDATOR) private readonly invalidator: CiRunsInvalidator,
  ) {}

  async execute(command: DeleteCiConnectionCommand): Promise<void> {
    const deletedId = await this.connections.deleteByProjectId(command.projectId);
    if (deletedId === null) throw new NotFoundError('The project has no CI connection.');
    await this.invalidator.invalidate(deletedId);
  }
}
