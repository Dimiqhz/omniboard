import { Inject, Injectable } from '@nestjs/common';
import type { CardKeyLookup, NumberedCard } from '../../application/ci/card-key-lookup.port.js';
import type { PrismaClient } from './generated/client.js';
import { PRISMA_CLIENT } from './prisma-client.provider.js';

@Injectable()
export class PrismaCardKeyLookup implements CardKeyLookup {
  constructor(@Inject(PRISMA_CLIENT) private readonly client: PrismaClient) {}

  async findByNumbers(
    projectId: string,
    numbers: readonly number[],
  ): Promise<readonly NumberedCard[]> {
    return this.client.card.findMany({
      where: { number: { in: [...numbers] }, archivedAt: null, board: { projectId } },
      select: { id: true, number: true, title: true },
      orderBy: { number: 'asc' },
    });
  }
}
