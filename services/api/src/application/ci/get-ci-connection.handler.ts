import { Inject } from '@nestjs/common';
import { type IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import type { CiConnection } from '@omniboard/contracts';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import {
  CI_CONNECTION_REPOSITORY,
  type CiConnectionRepository,
} from './ci-connection-repository.port.js';
import { GetCiConnectionQuery } from './get-ci-connection.query.js';
import { toCiConnection } from './to-ci-connection.js';

@QueryHandler(GetCiConnectionQuery)
export class GetCiConnectionHandler implements IQueryHandler<GetCiConnectionQuery, CiConnection> {
  constructor(
    @Inject(CI_CONNECTION_REPOSITORY) private readonly connections: CiConnectionRepository,
  ) {}

  async execute(query: GetCiConnectionQuery): Promise<CiConnection> {
    const connection = await this.connections.findByProjectId(query.projectId);
    if (connection === null) throw new NotFoundError('The project has no CI connection.');
    return toCiConnection(connection);
  }
}
