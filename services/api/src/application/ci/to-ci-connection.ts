import type { CiConnection } from '@omniboard/contracts';
import type { CiConnectionRecord } from './ci-connection-repository.port.js';

export function toCiConnection(record: CiConnectionRecord): CiConnection {
  return {
    id: record.id,
    projectId: record.projectId,
    provider: record.provider,
    repository: record.repository,
    createdAt: record.createdAt.toISOString(),
  };
}
