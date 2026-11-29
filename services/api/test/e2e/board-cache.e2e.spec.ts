import { randomUUID } from 'node:crypto';
import { CqrsModule, QueryBus, CommandBus } from '@nestjs/cqrs';
import { Test, type TestingModule } from '@nestjs/testing';
import type { BoardView } from '@omniboard/contracts';
import type { Redis } from 'ioredis';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GetBoardHandler } from '../../src/application/boards/get-board.handler.js';
import { GetBoardQuery } from '../../src/application/boards/get-board.query.js';
import { MoveCardCommand } from '../../src/application/cards/move-card.command.js';
import { MoveCardHandler } from '../../src/application/cards/move-card.handler.js';
import { CLOCK } from '../../src/application/clock.port.js';
import { ID_GENERATOR } from '../../src/application/id-generator.port.js';
import { APP_CONFIG, parseAppConfig } from '../../src/infrastructure/config/app-config.js';
import type { PrismaClient } from '../../src/infrastructure/prisma/generated/client.js';
import { PRISMA_CLIENT } from '../../src/infrastructure/prisma/prisma-client.provider.js';
import { PrismaModule } from '../../src/infrastructure/prisma/prisma.module.js';
import { REDIS_CLIENT } from '../../src/infrastructure/redis/redis-client.token.js';
import { TEST_AUTH_ENV } from './support/test-auth-env.js';

const UNUSED_API_PORT = '3000';

function testConfig() {
  return parseAppConfig({
    ...TEST_AUTH_ENV,
    NODE_ENV: 'test',
    API_PORT: UNUSED_API_PORT,
    DATABASE_URL: process.env['DATABASE_URL'],
    REDIS_URL: process.env['REDIS_URL'],
  });
}

function cardColumns(view: BoardView): Map<string, string> {
  return new Map(view.cards.map((card) => [card.id, card.columnId]));
}

describe('Board read cache (e2e)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaClient;
  let redis: Redis;
  let queries: QueryBus;
  let commands: CommandBus;
  let organizationId: string;
  let boardId: string;
  let sourceColumnId: string;
  let targetColumnId: string;
  let cardId: string;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [CqrsModule.forRoot(), PrismaModule],
      providers: [
        GetBoardHandler,
        MoveCardHandler,
        { provide: CLOCK, useValue: { now: () => new Date() } },
        { provide: ID_GENERATOR, useValue: { next: () => randomUUID() } },
      ],
    })
      .overrideProvider(APP_CONFIG)
      .useValue(testConfig())
      .compile();
    await moduleRef.init();
    prisma = moduleRef.get<PrismaClient>(PRISMA_CLIENT);
    redis = moduleRef.get<Redis>(REDIS_CLIENT);
    queries = moduleRef.get(QueryBus);
    commands = moduleRef.get(CommandBus);

    const organization = await prisma.organization.create({
      data: { name: 'Организация', slug: `cache-${randomUUID()}` },
    });
    organizationId = organization.id;
    const project = await prisma.project.create({
      data: { organizationId, key: 'CCH', name: 'Проект' },
    });
    const board = await prisma.board.create({ data: { projectId: project.id, name: 'Доска' } });
    boardId = board.id;
    const source = await prisma.column.create({ data: { boardId, name: 'Backlog', rank: 'a1' } });
    const target = await prisma.column.create({ data: { boardId, name: 'В работе', rank: 'a2' } });
    sourceColumnId = source.id;
    targetColumnId = target.id;
    const card = await prisma.card.create({
      data: { boardId, columnId: sourceColumnId, title: 'Починить деплой', rank: 'a1' },
    });
    cardId = card.id;
  });

  afterAll(async () => {
    await redis.del(`board:${boardId}:gen`);
    await prisma.card.deleteMany({ where: { boardId } });
    await prisma.project.deleteMany({ where: { organizationId } });
    await prisma.organization.deleteMany({ where: { id: organizationId } });
    await moduleRef.close();
  });

  it('serves a cached board, then shows the new state after a card move', async () => {
    const before = await queries.execute<GetBoardQuery, BoardView>(new GetBoardQuery(boardId));
    expect(cardColumns(before).get(cardId)).toBe(sourceColumnId);
    expect(await redis.get(`board:${boardId}:g0`)).not.toBeNull();

    await commands.execute(
      new MoveCardCommand(boardId, cardId, { toColumnId: targetColumnId, expectedVersion: 1 }),
    );
    const after = await queries.execute<GetBoardQuery, BoardView>(new GetBoardQuery(boardId));

    expect(cardColumns(after).get(cardId)).toBe(targetColumnId);
    expect(await redis.get(`board:${boardId}:gen`)).toBe('1');
  });
});
