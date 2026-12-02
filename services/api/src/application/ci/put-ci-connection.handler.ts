import { Inject } from '@nestjs/common';
import { type ICommandHandler, CommandHandler } from '@nestjs/cqrs';
import type { CiConnection } from '@omniboard/contracts';
import { CiRepositoryNotAllowedError } from '../../domain/errors/ci-repository-not-allowed.error.js';
import { ID_GENERATOR, type IdGenerator } from '../id-generator.port.js';
import {
  CI_CONNECTION_REPOSITORY,
  type CiConnectionRepository,
} from './ci-connection-repository.port.js';
import { CI_REPOSITORY_POLICY, type CiRepositoryPolicy } from './ci-repository-policy.port.js';
import { CI_RUNS_INVALIDATOR, type CiRunsInvalidator } from './ci-runs-invalidator.port.js';
import { PutCiConnectionCommand } from './put-ci-connection.command.js';
import { toCiConnection } from './to-ci-connection.js';

@CommandHandler(PutCiConnectionCommand)
export class PutCiConnectionHandler implements ICommandHandler<
  PutCiConnectionCommand,
  CiConnection
> {
  constructor(
    @Inject(CI_CONNECTION_REPOSITORY) private readonly connections: CiConnectionRepository,
    @Inject(CI_RUNS_INVALIDATOR) private readonly invalidator: CiRunsInvalidator,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(CI_REPOSITORY_POLICY) private readonly policy: CiRepositoryPolicy,
  ) {}

  async execute(command: PutCiConnectionCommand): Promise<CiConnection> {
    const { provider, repository } = command.request;
    if (!this.policy.isAllowed(provider, repository)) {
      throw new CiRepositoryNotAllowedError(`The ${provider} repository is not allowed.`);
    }
    const saved = await this.connections.upsert({
      newId: this.ids.next(),
      projectId: command.projectId,
      provider: command.request.provider,
      repository: command.request.repository,
    });
    await this.invalidator.invalidate(saved.id);
    return toCiConnection(saved);
  }
}
