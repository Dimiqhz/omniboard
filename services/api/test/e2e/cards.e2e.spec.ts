import { randomUUID } from 'node:crypto';
import {
  CARD_HISTORY_MAX_LIMIT,
  apiErrorBodySchema,
  boardViewSchema,
  cardEventsPageSchema,
  cardSchema,
} from '@omniboard/contracts';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiTestApp, seedProject, type ApiTestApp } from './support/create-api-test-app.js';
import { createBoard, createCard, createColumn } from './support/kanban-requests.js';

const EXTRA_EVENTS = 150;

function at<Item>(items: readonly Item[], index: number): Item {
  const item = items[index];
  if (item === undefined) throw new Error(`No item at index ${String(index)}`);
  return item;
}

describe('Cards REST (e2e)', () => {
  let api: ApiTestApp;
  let projectId: string;

  beforeAll(async () => {
    api = await createApiTestApp();
    ({ projectId } = await seedProject(api.prisma));
  });

  afterAll(async () => {
    await api.app.close();
  });

  async function newBoardWithColumns(wipLimits: (number | null)[] = [null, null]) {
    const board = await createBoard(api.server, projectId);
    const columns = [];
    for (const wipLimit of wipLimits) {
      columns.push(await createColumn(api.server, board.id, { wipLimit }));
    }
    return { board, columns };
  }

  async function cardOrder(boardId: string, columnId: string): Promise<string[]> {
    const response = await request(api.server).get(`/boards/${boardId}`);
    return boardViewSchema
      .parse(response.body)
      .cards.filter((card) => card.columnId === columnId)
      .map((card) => card.id);
  }

  it('creates a card at the end of a column and answers 201 with version 1', async () => {
    const { board, columns } = await newBoardWithColumns([null]);
    const column = at(columns, 0);

    const response = await request(api.server)
      .post(`/boards/${board.id}/cards`)
      .send({ columnId: column.id, title: '  Настроить CI  ', description: 'Шаги и ссылки' });

    expect(response.status).toBe(201);
    expect(cardSchema.parse(response.body)).toMatchObject({
      boardId: board.id,
      columnId: column.id,
      title: 'Настроить CI',
      description: 'Шаги и ссылки',
      version: 1,
    });
  });

  it('creates a card at a requested position between two neighbours', async () => {
    const { board, columns } = await newBoardWithColumns([null]);
    const column = at(columns, 0);
    const top = await createCard(api.server, board.id, column.id, { title: 'Верхняя' });
    const bottom = await createCard(api.server, board.id, column.id, { title: 'Нижняя' });

    const middle = await createCard(api.server, board.id, column.id, {
      title: 'Средняя',
      afterCardId: top.id,
      beforeCardId: bottom.id,
    });

    expect(await cardOrder(board.id, column.id)).toEqual([top.id, middle.id, bottom.id]);
  });

  it('answers 404 when the column is not on the board', async () => {
    const { board } = await newBoardWithColumns([]);

    const response = await request(api.server)
      .post(`/boards/${board.id}/cards`)
      .send({ columnId: randomUUID(), title: 'Карточка', description: '' });

    expect(response.status).toBe(404);
    expect(apiErrorBodySchema.parse(response.body).error.code).toBe('NOT_FOUND');
  });

  it('reads a card by id and answers 404 for an unknown one', async () => {
    const { board, columns } = await newBoardWithColumns([null]);
    const card = await createCard(api.server, board.id, at(columns, 0).id);

    const found = await request(api.server).get(`/boards/${board.id}/cards/${card.id}`);
    const missing = await request(api.server).get(`/boards/${board.id}/cards/${randomUUID()}`);

    expect(found.status).toBe(200);
    expect(cardSchema.parse(found.body)).toEqual(card);
    expect(missing.status).toBe(404);
  });

  it('updates a card with the current version and bumps the version', async () => {
    const { board, columns } = await newBoardWithColumns([null]);
    const card = await createCard(api.server, board.id, at(columns, 0).id, { title: 'Было' });

    const response = await request(api.server)
      .patch(`/boards/${board.id}/cards/${card.id}`)
      .send({ title: 'Стало', expectedVersion: card.version });

    expect(response.status).toBe(200);
    expect(cardSchema.parse(response.body)).toMatchObject({
      title: 'Стало',
      version: card.version + 1,
    });
  });

  it('answers 409 VERSION_CONFLICT for a stale version and leaves the card unchanged', async () => {
    const { board, columns } = await newBoardWithColumns([null]);
    const card = await createCard(api.server, board.id, at(columns, 0).id, { title: 'Исходное' });
    const path = `/boards/${board.id}/cards/${card.id}`;
    await request(api.server).patch(path).send({ title: 'Первая правка', expectedVersion: 1 });

    const stale = await request(api.server)
      .patch(path)
      .send({ title: 'Вторая правка', expectedVersion: 1 });

    expect(stale.status).toBe(409);
    expect(apiErrorBodySchema.parse(stale.body).error.code).toBe('VERSION_CONFLICT');
    const current = cardSchema.parse((await request(api.server).get(path)).body);
    expect(current).toMatchObject({ title: 'Первая правка', version: 2 });
  });

  it('answers 400 when an update names no field to change', async () => {
    const { board, columns } = await newBoardWithColumns([null]);
    const card = await createCard(api.server, board.id, at(columns, 0).id);

    const response = await request(api.server)
      .patch(`/boards/${board.id}/cards/${card.id}`)
      .send({ expectedVersion: card.version });

    expect(response.status).toBe(400);
  });

  it('moves a card inside its column to the front, naming the neighbour', async () => {
    const { board, columns } = await newBoardWithColumns([null]);
    const column = at(columns, 0);
    const first = await createCard(api.server, board.id, column.id);
    const second = await createCard(api.server, board.id, column.id);

    const response = await request(api.server)
      .post(`/boards/${board.id}/cards/${second.id}/move`)
      .send({ toColumnId: column.id, beforeCardId: first.id, expectedVersion: second.version });

    expect(response.status).toBe(200);
    expect(cardSchema.parse(response.body).version).toBe(second.version + 1);
    expect(await cardOrder(board.id, column.id)).toEqual([second.id, first.id]);
  });

  it('moves a card to another column between two neighbours', async () => {
    const { board, columns } = await newBoardWithColumns([null, null]);
    const [source, target] = [at(columns, 0), at(columns, 1)];
    const moved = await createCard(api.server, board.id, source.id, { title: 'Переносимая' });
    const upper = await createCard(api.server, board.id, target.id, { title: 'Верх' });
    const lower = await createCard(api.server, board.id, target.id, { title: 'Низ' });

    const response = await request(api.server)
      .post(`/boards/${board.id}/cards/${moved.id}/move`)
      .send({
        toColumnId: target.id,
        afterCardId: upper.id,
        beforeCardId: lower.id,
        expectedVersion: moved.version,
      });

    expect(response.status).toBe(200);
    expect(cardSchema.parse(response.body).columnId).toBe(target.id);
    expect(await cardOrder(board.id, target.id)).toEqual([upper.id, moved.id, lower.id]);
    expect(await cardOrder(board.id, source.id)).toEqual([]);
  });

  it('answers 409 WIP_LIMIT_EXCEEDED when the target column is full, but reorders inside it', async () => {
    const { board, columns } = await newBoardWithColumns([null, 1]);
    const [source, limited] = [at(columns, 0), at(columns, 1)];
    const resident = await createCard(api.server, board.id, limited.id);
    const visitor = await createCard(api.server, board.id, source.id);

    const rejected = await request(api.server)
      .post(`/boards/${board.id}/cards/${visitor.id}/move`)
      .send({ toColumnId: limited.id, expectedVersion: visitor.version });
    const reordered = await request(api.server)
      .post(`/boards/${board.id}/cards/${resident.id}/move`)
      .send({ toColumnId: limited.id, expectedVersion: resident.version });

    expect(rejected.status).toBe(409);
    expect(apiErrorBodySchema.parse(rejected.body).error.code).toBe('WIP_LIMIT_EXCEEDED');
    expect(await cardOrder(board.id, source.id)).toEqual([visitor.id]);
    expect(reordered.status).toBe(200);
    expect(await cardOrder(board.id, limited.id)).toEqual([resident.id]);
  });

  it('answers 409 VERSION_CONFLICT when moving with a stale version', async () => {
    const { board, columns } = await newBoardWithColumns([null, null]);
    const card = await createCard(api.server, board.id, at(columns, 0).id);

    const response = await request(api.server)
      .post(`/boards/${board.id}/cards/${card.id}/move`)
      .send({ toColumnId: at(columns, 1).id, expectedVersion: card.version + 5 });

    expect(response.status).toBe(409);
    expect(apiErrorBodySchema.parse(response.body).error.code).toBe('VERSION_CONFLICT');
  });

  it('answers 422 INVALID_POSITION when the neighbour is not in the target column', async () => {
    const { board, columns } = await newBoardWithColumns([null, null]);
    const [source, target] = [at(columns, 0), at(columns, 1)];
    const card = await createCard(api.server, board.id, source.id);
    const stranger = await createCard(api.server, board.id, source.id);

    const response = await request(api.server)
      .post(`/boards/${board.id}/cards/${card.id}/move`)
      .send({ toColumnId: target.id, afterCardId: stranger.id, expectedVersion: card.version });

    expect(response.status).toBe(422);
    expect(apiErrorBodySchema.parse(response.body).error.code).toBe('INVALID_POSITION');
  });

  it('archives a card on delete: 204, hidden from reads, row and history kept', async () => {
    const { board, columns } = await newBoardWithColumns([null]);
    const card = await createCard(api.server, board.id, at(columns, 0).id);
    const path = `/boards/${board.id}/cards/${card.id}`;

    const deleted = await request(api.server).delete(path);

    expect(deleted.status).toBe(204);
    expect((await request(api.server).get(path)).status).toBe(404);
    expect(await cardOrder(board.id, at(columns, 0).id)).toEqual([]);
    const row = await api.prisma.card.findUniqueOrThrow({ where: { id: card.id } });
    expect(row.archivedAt).not.toBeNull();
    expect(await api.prisma.cardEvent.count({ where: { cardId: card.id } })).toBeGreaterThan(0);
    expect((await request(api.server).delete(path)).status).toBe(404);
  });

  it('records created, updated and moved in the card history, oldest first', async () => {
    const { board, columns } = await newBoardWithColumns([null, null]);
    const card = await createCard(api.server, board.id, at(columns, 0).id);
    const path = `/boards/${board.id}/cards/${card.id}`;
    const updated = cardSchema.parse(
      (await request(api.server).patch(path).send({ title: 'Правка', expectedVersion: 1 })).body,
    );
    await request(api.server)
      .post(`${path}/move`)
      .send({ toColumnId: at(columns, 1).id, expectedVersion: updated.version });

    const response = await request(api.server).get(`${path}/events`);

    expect(response.status).toBe(200);
    const page = cardEventsPageSchema.parse(response.body);
    expect(page.items.map((event) => event.type)).toEqual(['created', 'updated', 'moved']);
    expect(page.items[1]?.changedFields).toEqual(['title']);
    expect(page.items[2]).toMatchObject({
      fromColumnId: at(columns, 0).id,
      toColumnId: at(columns, 1).id,
    });
    expect(page.nextCursor).toBeNull();
  });

  it('pages the card history with a cursor', async () => {
    const { board, columns } = await newBoardWithColumns([null, null]);
    const card = await createCard(api.server, board.id, at(columns, 0).id);
    const path = `/boards/${board.id}/cards/${card.id}`;
    await request(api.server).patch(path).send({ title: 'Правка', expectedVersion: 1 });
    await request(api.server)
      .post(`${path}/move`)
      .send({ toColumnId: at(columns, 1).id, expectedVersion: 2 });

    const first = cardEventsPageSchema.parse(
      (await request(api.server).get(`${path}/events?limit=2`)).body,
    );
    const second = cardEventsPageSchema.parse(
      (await request(api.server).get(`${path}/events?limit=2&cursor=${first.nextCursor ?? ''}`))
        .body,
    );

    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
    expect(second.items.map((event) => event.type)).toEqual(['moved']);
    expect(second.nextCursor).toBeNull();
  });

  it('bounds a history page at the maximum limit and offers the next cursor', async () => {
    const { board, columns } = await newBoardWithColumns([null]);
    const card = await createCard(api.server, board.id, at(columns, 0).id);
    const startedAt = Date.now();
    await api.prisma.cardEvent.createMany({
      data: Array.from({ length: EXTRA_EVENTS }, (_, index) => ({
        cardId: card.id,
        boardId: board.id,
        type: 'updated' as const,
        changedFields: ['title'],
        occurredAt: new Date(startedAt + (index + 1) * 1000),
      })),
    });
    const path = `/boards/${board.id}/cards/${card.id}/events`;

    const page = cardEventsPageSchema.parse(
      (await request(api.server).get(`${path}?limit=${String(CARD_HISTORY_MAX_LIMIT)}`)).body,
    );
    const rest = cardEventsPageSchema.parse(
      (
        await request(api.server).get(
          `${path}?limit=${String(CARD_HISTORY_MAX_LIMIT)}&cursor=${page.nextCursor ?? ''}`,
        )
      ).body,
    );

    expect(page.items).toHaveLength(CARD_HISTORY_MAX_LIMIT);
    expect(page.nextCursor).not.toBeNull();
    expect(rest.items).toHaveLength(EXTRA_EVENTS + 1 - CARD_HISTORY_MAX_LIMIT);
    expect(rest.nextCursor).toBeNull();
  });

  it('answers 404 for the history of an unknown card', async () => {
    const { board } = await newBoardWithColumns([]);

    const response = await request(api.server).get(
      `/boards/${board.id}/cards/${randomUUID()}/events`,
    );

    expect(response.status).toBe(404);
  });
});
