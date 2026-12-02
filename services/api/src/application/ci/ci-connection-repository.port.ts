import type { CiProvider } from '@omniboard/contracts';

/** A project's CI connection together with the project key used in card keys. */
export interface CiConnectionRecord {
  readonly id: string;
  readonly projectId: string;
  readonly projectKey: string;
  readonly provider: CiProvider;
  readonly repository: string;
  readonly createdAt: Date;
}

export interface CiConnectionInput {
  /** Used only when the project has no connection yet; an existing connection keeps its id. */
  readonly newId: string;
  readonly projectId: string;
  readonly provider: CiProvider;
  readonly repository: string;
}

export interface CiConnectionRepository {
  findByProjectId(projectId: string): Promise<CiConnectionRecord | null>;
  /** Creates the project's connection or replaces its provider and repository. */
  upsert(input: CiConnectionInput): Promise<CiConnectionRecord>;
  /** Removes the connection and returns its id, or `null` if the project had none. */
  deleteByProjectId(projectId: string): Promise<string | null>;
}

export const CI_CONNECTION_REPOSITORY = Symbol('CI_CONNECTION_REPOSITORY');
