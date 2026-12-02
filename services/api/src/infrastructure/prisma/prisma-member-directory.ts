import { Inject, Injectable } from '@nestjs/common';
import type {
  Member,
  MemberListQuery,
  MemberPage,
  MemberSortField,
  SortOrder,
} from '@omniboard/contracts';
import type { MemberDirectory } from '../../application/members/member-directory.port.js';
import type { Prisma, PrismaClient } from './generated/client.js';
import { escapeLikePattern } from './escape-like-pattern.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';

const MEMBER_SELECT = {
  userId: true,
  role: true,
  joinedAt: true,
  user: { select: { email: true, displayName: true } },
  customRole: { select: { id: true, name: true } },
} satisfies Prisma.MembershipSelect;

type MemberRow = Prisma.MembershipGetPayload<{ select: typeof MEMBER_SELECT }>;

/**
 * Allow-list of sort keys: `sort` only selects an entry and never reaches the query as a column
 * name. `userId` breaks ties to keep page boundaries stable.
 */
const ORDER_BY: Readonly<
  Record<MemberSortField, (order: SortOrder) => Prisma.MembershipOrderByWithRelationInput[]>
> = {
  name: (order) => [{ user: { displayName: order } }, { userId: 'asc' }],
  email: (order) => [{ user: { email: order } }, { userId: 'asc' }],
  role: (order) => [{ role: order }, { userId: 'asc' }],
  joinedAt: (order) => [{ joinedAt: order }, { userId: 'asc' }],
};

function toMember(row: MemberRow): Member {
  return {
    userId: row.userId,
    email: row.user.email,
    displayName: row.user.displayName,
    role: row.role,
    customRole: row.customRole,
    joinedAt: row.joinedAt.toISOString(),
  };
}

/** Uses parameterized `ILIKE '%…%'` with `%`, `_` and `\` in the text escaped to stay literal. */
function whereOf(organizationId: string, query: MemberListQuery): Prisma.MembershipWhereInput {
  const { role, q: text } = query;
  const q = text === undefined ? undefined : escapeLikePattern(text);
  return {
    organizationId,
    ...(role === undefined ? {} : { role }),
    ...(q === undefined
      ? {}
      : {
          user: {
            OR: [
              { displayName: { contains: q, mode: 'insensitive' } },
              { email: { contains: q, mode: 'insensitive' } },
            ],
          },
        }),
  };
}

@Injectable()
export class PrismaMemberDirectory implements MemberDirectory {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  async list(organizationId: string, query: MemberListQuery): Promise<MemberPage> {
    const where = whereOf(organizationId, query);
    const [rows, total] = await Promise.all([
      this.client.membership.findMany({
        where,
        select: MEMBER_SELECT,
        orderBy: ORDER_BY[query.sort](query.order),
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.client.membership.count({ where }),
    ]);
    return { items: rows.map(toMember), total, page: query.page, limit: query.limit };
  }
}
