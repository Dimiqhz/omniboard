import { Inject, Injectable } from '@nestjs/common';
import type {
  BillingRepositories,
  BillingUnitOfWork,
} from '../../application/billing/billing-unit-of-work.port.js';
import type { PrismaClient } from './generated/client.js';
import {
  PrismaBillingOrganizations,
  PrismaInvoiceStore,
  PrismaPlanUsageReader,
} from './prisma-billing-repositories.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';
import { translatePrismaError } from './prisma-error.js';

const TRANSACTION_MAX_WAIT_MS = 2_000;
const TRANSACTION_TIMEOUT_MS = 5_000;

@Injectable()
export class PrismaBillingUnitOfWork implements BillingUnitOfWork {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  async run<T>(work: (repositories: BillingRepositories) => Promise<T>): Promise<T> {
    try {
      return await this.client.$transaction(
        (tx) =>
          work({
            organizations: new PrismaBillingOrganizations(tx),
            usage: new PrismaPlanUsageReader(tx),
            invoices: new PrismaInvoiceStore(tx),
          }),
        { maxWait: TRANSACTION_MAX_WAIT_MS, timeout: TRANSACTION_TIMEOUT_MS },
      );
    } catch (error) {
      throw translatePrismaError(error);
    }
  }
}
