import { Inject, Injectable } from '@nestjs/common';
import {
  MEMBERSHIPS_MAX_COUNT,
  type CurrentUser,
  type MembershipSummary,
} from '@omniboard/contracts';
import type {
  StoredUserCredentials,
  UserAccountRepository,
} from '../../application/auth/user-account-repository.port.js';
import { EmailTakenError } from '../../domain/errors/email-taken.error.js';
import type { NewAccount } from '../../domain/identity/new-account.js';
import { Prisma, type PrismaClient } from './generated/client.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';

const UNIQUE_CONSTRAINT_FAILED = 'P2002';
const TRANSACTION_MAX_WAIT_MS = 2_000;
const TRANSACTION_TIMEOUT_MS = 5_000;

const CURRENT_USER_SELECT = { id: true, email: true, displayName: true } as const;

@Injectable()
export class PrismaUserAccountRepository implements UserAccountRepository {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  findCredentialsByEmail(email: string): Promise<StoredUserCredentials | null> {
    return this.client.user.findUnique({
      where: { email },
      select: { ...CURRENT_USER_SELECT, passwordHash: true },
    });
  }

  findById(userId: string): Promise<CurrentUser | null> {
    return this.client.user.findUnique({ where: { id: userId }, select: CURRENT_USER_SELECT });
  }

  async listMemberships(userId: string): Promise<MembershipSummary[]> {
    const rows = await this.client.membership.findMany({
      where: { userId },
      select: { organizationId: true, role: true, organization: { select: { name: true } } },
      orderBy: [{ joinedAt: 'asc' }, { organizationId: 'asc' }],
      take: MEMBERSHIPS_MAX_COUNT,
    });
    return rows.map((row) => ({
      organizationId: row.organizationId,
      organizationName: row.organization.name,
      role: row.role,
    }));
  }

  async createWithOrganization(account: NewAccount): Promise<void> {
    const { user, organization, ownerRole } = account;
    await this.client.$transaction(
      async (tx) => {
        try {
          await tx.user.create({
            data: {
              id: user.id,
              email: user.email,
              displayName: user.displayName,
              passwordHash: user.passwordHash,
              createdAt: user.createdAt,
              consentGivenAt: user.consentGivenAt,
            },
          });
        } catch (error) {
          if (
            error instanceof Prisma.PrismaClientKnownRequestError &&
            error.code === UNIQUE_CONSTRAINT_FAILED
          ) {
            throw new EmailTakenError('Email is already registered.', { cause: error });
          }
          throw error;
        }
        await tx.organization.create({ data: organization });
        await tx.membership.create({
          data: { organizationId: organization.id, userId: user.id, role: ownerRole },
        });
      },
      { maxWait: TRANSACTION_MAX_WAIT_MS, timeout: TRANSACTION_TIMEOUT_MS },
    );
  }
}
