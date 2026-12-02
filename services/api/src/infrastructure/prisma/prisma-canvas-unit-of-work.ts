import { Inject, Injectable } from '@nestjs/common';
import type {
  CanvasRepositories,
  CanvasUnitOfWork,
} from '../../application/canvas-unit-of-work.port.js';
import type { PrismaClient } from './generated/client.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';
import { PrismaCanvasRepository } from './prisma-canvas-repository.js';
import { PrismaCanvasVersionRepository } from './prisma-canvas-version-repository.js';
import { translatePrismaError } from './prisma-error.js';

const TRANSACTION_MAX_WAIT_MS = 2_000;
const TRANSACTION_TIMEOUT_MS = 5_000;

@Injectable()
export class PrismaCanvasUnitOfWork implements CanvasUnitOfWork {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  async run<T>(work: (repositories: CanvasRepositories) => Promise<T>): Promise<T> {
    try {
      return await this.client.$transaction(
        (tx) =>
          work({
            canvases: new PrismaCanvasRepository(tx),
            versions: new PrismaCanvasVersionRepository(tx),
          }),
        { maxWait: TRANSACTION_MAX_WAIT_MS, timeout: TRANSACTION_TIMEOUT_MS },
      );
    } catch (error) {
      throw translatePrismaError(error);
    }
  }
}
