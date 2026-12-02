import { Inject, Injectable } from '@nestjs/common';
import type {
  CiConnectionInput,
  CiConnectionRecord,
  CiConnectionRepository,
} from '../../application/ci/ci-connection-repository.port.js';
import { Prisma, type CiProvider, type PrismaClient } from './generated/client.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';
import { translatePrismaError } from './prisma-error.js';

const RECORD_NOT_FOUND = 'P2025';
const WITH_PROJECT_KEY = { project: { select: { key: true } } } as const;

interface ConnectionRow {
  readonly id: string;
  readonly projectId: string;
  readonly provider: CiProvider;
  readonly repository: string;
  readonly createdAt: Date;
  readonly project: { readonly key: string };
}

function toRecord(row: ConnectionRow): CiConnectionRecord {
  return {
    id: row.id,
    projectId: row.projectId,
    projectKey: row.project.key,
    provider: row.provider,
    repository: row.repository,
    createdAt: row.createdAt,
  };
}

@Injectable()
export class PrismaCiConnectionRepository implements CiConnectionRepository {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  async findByProjectId(projectId: string): Promise<CiConnectionRecord | null> {
    const row = await this.client.ciConnection.findUnique({
      where: { projectId },
      include: WITH_PROJECT_KEY,
    });
    return row === null ? null : toRecord(row);
  }

  async upsert(input: CiConnectionInput): Promise<CiConnectionRecord> {
    try {
      const row = await this.client.ciConnection.upsert({
        where: { projectId: input.projectId },
        create: {
          id: input.newId,
          projectId: input.projectId,
          provider: input.provider,
          repository: input.repository,
        },
        update: { provider: input.provider, repository: input.repository },
        include: WITH_PROJECT_KEY,
      });
      return toRecord(row);
    } catch (error) {
      throw translatePrismaError(error);
    }
  }

  async deleteByProjectId(projectId: string): Promise<string | null> {
    try {
      const deleted = await this.client.ciConnection.delete({
        where: { projectId },
        select: { id: true },
      });
      return deleted.id;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === RECORD_NOT_FOUND
      ) {
        return null;
      }
      throw error;
    }
  }
}
