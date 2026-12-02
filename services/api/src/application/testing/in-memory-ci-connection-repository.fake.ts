import type {
  CiConnectionInput,
  CiConnectionRecord,
  CiConnectionRepository,
} from '../ci/ci-connection-repository.port.js';
import { FIXED_CLOCK_START } from './fixed-clock.fake.js';

/**
 * `CiConnectionRepository` over a map keyed by project id; project keys are taken from
 * `projectKeys`.
 */
export class InMemoryCiConnectionRepository implements CiConnectionRepository {
  readonly connections = new Map<string, CiConnectionRecord>();
  /** Project id → project key; a project without an entry is filed under `FLOW`. */
  readonly projectKeys = new Map<string, string>();

  findByProjectId(projectId: string): Promise<CiConnectionRecord | null> {
    return Promise.resolve(this.connections.get(projectId) ?? null);
  }

  upsert(input: CiConnectionInput): Promise<CiConnectionRecord> {
    const existing = this.connections.get(input.projectId);
    const record: CiConnectionRecord = {
      id: existing?.id ?? input.newId,
      projectId: input.projectId,
      projectKey: this.projectKeys.get(input.projectId) ?? 'FLOW',
      provider: input.provider,
      repository: input.repository,
      createdAt: existing?.createdAt ?? FIXED_CLOCK_START,
    };
    this.connections.set(input.projectId, record);
    return Promise.resolve(record);
  }

  deleteByProjectId(projectId: string): Promise<string | null> {
    const existing = this.connections.get(projectId);
    this.connections.delete(projectId);
    return Promise.resolve(existing?.id ?? null);
  }
}
