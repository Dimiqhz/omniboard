import { beforeEach, describe, expect, it } from 'vitest';
import { isRepositoryOwnerAllowed } from '../../domain/ci/repository-owner.js';
import { CiRepositoryNotAllowedError } from '../../domain/errors/ci-repository-not-allowed.error.js';
import { NotFoundError } from '../../domain/errors/not-found.error.js';
import { InMemoryCiConnectionRepository } from '../testing/in-memory-ci-connection-repository.fake.js';
import { RecordingCiRunsInvalidator } from '../testing/recording-ci-runs-invalidator.fake.js';
import { SequentialIdGenerator } from '../testing/sequential-id-generator.fake.js';
import type { CiRepositoryPolicy } from './ci-repository-policy.port.js';
import { DeleteCiConnectionCommand } from './delete-ci-connection.command.js';
import { DeleteCiConnectionHandler } from './delete-ci-connection.handler.js';
import { GetCiConnectionHandler } from './get-ci-connection.handler.js';
import { GetCiConnectionQuery } from './get-ci-connection.query.js';
import { InvalidateCiRunsCommand } from './invalidate-ci-runs.command.js';
import { InvalidateCiRunsHandler } from './invalidate-ci-runs.handler.js';
import { PutCiConnectionCommand } from './put-ci-connection.command.js';
import { PutCiConnectionHandler } from './put-ci-connection.handler.js';

const PROJECT_ID = '11111111-1111-4111-8111-111111111111';

function allowOwners(owners: readonly string[]): CiRepositoryPolicy {
  return { isAllowed: (_provider, repository) => isRepositoryOwnerAllowed(repository, owners) };
}

describe('CI connection handlers', () => {
  let connections: InMemoryCiConnectionRepository;
  let invalidator: RecordingCiRunsInvalidator;
  let put: PutCiConnectionHandler;

  beforeEach(() => {
    connections = new InMemoryCiConnectionRepository();
    invalidator = new RecordingCiRunsInvalidator();
    put = new PutCiConnectionHandler(
      connections,
      invalidator,
      new SequentialIdGenerator(),
      allowOwners(['acme']),
    );
  });

  it('creates a connection and reads it back', async () => {
    const created = await put.execute(
      new PutCiConnectionCommand(PROJECT_ID, { provider: 'github', repository: 'acme/app' }),
    );

    const read = await new GetCiConnectionHandler(connections).execute(
      new GetCiConnectionQuery(PROJECT_ID),
    );

    expect(read).toEqual(created);
    expect(created).toMatchObject({
      projectId: PROJECT_ID,
      provider: 'github',
      repository: 'acme/app',
    });
  });

  it('keeps the id when the repository is replaced and drops the stored runs of that id', async () => {
    const first = await put.execute(
      new PutCiConnectionCommand(PROJECT_ID, { provider: 'github', repository: 'acme/app' }),
    );
    const second = await put.execute(
      new PutCiConnectionCommand(PROJECT_ID, { provider: 'gitlab', repository: 'acme/team/app' }),
    );

    expect(second.id).toBe(first.id);
    expect(second).toMatchObject({ provider: 'gitlab', repository: 'acme/team/app' });
    expect(invalidator.invalidated).toEqual([first.id, first.id]);
  });

  it('refuses a repository the policy does not allow and stores and invalidates nothing', async () => {
    await expect(
      put.execute(
        new PutCiConnectionCommand(PROJECT_ID, { provider: 'github', repository: 'rival/secret' }),
      ),
    ).rejects.toBeInstanceOf(CiRepositoryNotAllowedError);

    expect(connections.connections.size).toBe(0);
    expect(invalidator.invalidated).toEqual([]);
  });

  it('answers 404 when reading a project without a connection', async () => {
    await expect(
      new GetCiConnectionHandler(connections).execute(new GetCiConnectionQuery(PROJECT_ID)),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it('deletes the connection and drops its stored runs', async () => {
    const created = await put.execute(
      new PutCiConnectionCommand(PROJECT_ID, { provider: 'github', repository: 'acme/app' }),
    );
    invalidator.invalidated.length = 0;

    await new DeleteCiConnectionHandler(connections, invalidator).execute(
      new DeleteCiConnectionCommand(PROJECT_ID),
    );

    expect(connections.connections.size).toBe(0);
    expect(invalidator.invalidated).toEqual([created.id]);
  });

  it('answers 404 when deleting a connection that is not there, and drops nothing', async () => {
    await expect(
      new DeleteCiConnectionHandler(connections, invalidator).execute(
        new DeleteCiConnectionCommand(PROJECT_ID),
      ),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(invalidator.invalidated).toEqual([]);
  });

  it('invalidates the runs of the connection a webhook names', async () => {
    await new InvalidateCiRunsHandler(invalidator).execute(
      new InvalidateCiRunsCommand('55555555-5555-4555-8555-555555555555'),
    );

    expect(invalidator.invalidated).toEqual(['55555555-5555-4555-8555-555555555555']);
  });
});
