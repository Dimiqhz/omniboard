import { PrismaPg } from '@prisma/adapter-pg';
import type { Provider } from '@nestjs/common';
import type { Pool } from 'pg';
import { PG_POOL } from '../postgres/postgres.module.js';
import { PrismaClient } from './generated/client.js';

export const PRISMA_CLIENT = Symbol('PRISMA_CLIENT');

/**
 * Client on top of the shared `PG_POOL`, so there is one pool per process; `PostgresModule` sets
 * its maximum connections and closes it.
 */
export const prismaClientProvider: Provider<PrismaClient> = {
  provide: PRISMA_CLIENT,
  inject: [PG_POOL],
  useFactory: (pool: Pool) => new PrismaClient({ adapter: new PrismaPg(pool) }),
};
