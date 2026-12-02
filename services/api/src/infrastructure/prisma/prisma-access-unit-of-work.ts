import { Inject, Injectable } from '@nestjs/common';
import type {
  AccessRepositories,
  AccessUnitOfWork,
} from '../../application/members/access-unit-of-work.port.js';
import type { PrismaClient } from './generated/client.js';
import {
  PrismaInvitationStore,
  PrismaMemberStore,
  PrismaOrganizationLock,
  PrismaRoleStore,
  PrismaUserLookup,
} from './prisma-access-repositories.js';
import {
  PrismaOrganizationPlanReader,
  PrismaPlanUsageReader,
} from './prisma-billing-repositories.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';
import { translatePrismaError } from './prisma-error.js';

const TRANSACTION_MAX_WAIT_MS = 2_000;
const TRANSACTION_TIMEOUT_MS = 5_000;

@Injectable()
export class PrismaAccessUnitOfWork implements AccessUnitOfWork {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  async run<T>(work: (repositories: AccessRepositories) => Promise<T>): Promise<T> {
    try {
      return await this.client.$transaction(
        (tx) =>
          work({
            organizations: new PrismaOrganizationLock(tx),
            members: new PrismaMemberStore(tx),
            roles: new PrismaRoleStore(tx),
            invitations: new PrismaInvitationStore(tx),
            users: new PrismaUserLookup(tx),
            plans: new PrismaOrganizationPlanReader(tx),
            seats: new PrismaPlanUsageReader(tx),
          }),
        { maxWait: TRANSACTION_MAX_WAIT_MS, timeout: TRANSACTION_TIMEOUT_MS },
      );
    } catch (error) {
      throw translatePrismaError(error);
    }
  }
}
