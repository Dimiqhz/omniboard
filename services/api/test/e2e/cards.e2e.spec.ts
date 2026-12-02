import { randomUUID } from 'node:crypto';
import {
  CARD_HISTORY_MAX_LIMIT,
  apiErrorBodySchema,
  boardViewSchema,
  cardEventsPageSchema,
  cardSchema,
  REALTIME_SCHEMA_VERSION,
} from '@omniboard/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiTestApp, type ApiTestApp } from './support/create-api-test-app.js';
import { createBoard, createCard, createColumn } from './support/kanban-requests.js';
import { errorCodeOf } from './support/error-code.js';
import { baseUrlOf, TestClient } from './support/realtime-clients.js';
import {
  seedWorkspace,
  type TestMember,
  type TestWorkspace,
} from './support/workspace-fixtures.js';

const EXTRA_EVENTS = 150;

function at<Item>(items: readonly Item[], index: number): Item {
  const item = items[index];
  if (item === undefined) throw new Error(`No item at index ${String(index)}`);
  return item;
}

describe('Cards REST (e2e)', () => {
  let api: ApiTestApp;
  let projectId: string;
  let owner: TestMember;
  let workspace: TestWorkspace;

  beforeAll(async () => {
    api = await createApiTestApp();
    workspace = await seedWorkspace(api);
    ({ projectId, owner } = workspace);
  });

  afterAll(async () => {
    await api.app.close();
  });

  async function newBoardWithColumns(wipLimits: (number | null)[] = [null, null]) {
    const board = await createBoard(owner.http, projectId);
    const columns = [];
    for (const wipLimit of wipLimits) {
      columns.push(await createColumn(owner.http, board.id, { wipLimit }));
    }
    return { board, columns };
  }

  async function cardOrder(boardId: string, columnId: string): Promise<string[]> {
    const response = await owner.http.get(`/boards/${boardId}`);
    return boardViewSchema
      .parse(response.body)
      .cards.filter((card) => card.columnId === columnId)
      .map((card) => card.id);
  }

  it('creates a card at the end of a column and answers 201 with version 1', async () => {
    const { board, columns } = await newBoardWithColumns([null]);
    const column = at(columns, 0);

    const response = await owner.http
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
    const top = await createCard(owner.http, board.id, column.id, { title: 'Верхняя' });
    const bottom = await createCard(owner.http, board.id, column.id, { title: 'Нижняя' });

    const middle = await createCard(owner.http, board.id, column.id, {
      title: 'Средняя',
      afterCardId: top.id,
      beforeCardId: bottom.id,
    });

    expect(await cardOrder(board.id, column.id)).toEqual([top.id, middle.id, bottom.id]);
  });

  it('answers 404 when the column is not on the board', async () => {
    const { board } = await newBoardWithColumns([]);

    const response = await owner.http
      .post(`/boards/${board.id}/cards`)
      .send({ columnId: randomUUID(), title: 'Карточка', description: '' });

    expect(response.status).toBe(404);
    expect(apiErrorBodySchema.parse(response.body).error.code).toBe('NOT_FOUND');
  });

  it('reads a card by id and answers 404 for an unknown one', async () => {
    const { board, columns } = await newBoardWithColumns([null]);
    const card = await createCard(owner.http, board.id, at(columns, 0).id);

    const found = await owner.http.get(`/boards/${board.id}/cards/${card.id}`);
    const missing = await owner.http.get(`/boards/${board.id}/cards/${randomUUID()}`);

    expect(found.status).toBe(200);
    expect(cardSchema.parse(found.body)).toEqual(card);
    expect(missing.status).toBe(404);
  });

  it('updates a card with the current version and bumps the version', async () => {
    const { board, columns } = await newBoardWithColumns([null]);
    const card = await createCard(owner.http, board.id, at(columns, 0).id, { title: 'Было' });

    const response = await owner.http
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
    const card = await createCard(owner.http, board.id, at(columns, 0).id, { title: 'Исходное' });
    const path = `/boards/${board.id}/cards/${card.id}`;
    await owner.http.patch(path).send({ title: 'Первая правка', expectedVersion: 1 });

    const stale = await owner.http.patch(path).send({ title: 'Вторая правка', expectedVersion: 1 });

    expect(stale.status).toBe(409);
    expect(apiErrorBodySchema.parse(stale.body).error.code).toBe('VERSION_CONFLICT');
    const current = cardSchema.parse((await owner.http.get(path)).body);
    expect(current).toMatchObject({ title: 'Первая правка', version: 2 });
  });

  it('answers 400 when an update names no field to change', async () => {
    const { board, columns } = await newBoardWithColumns([null]);
    const card = await createCard(owner.http, board.id, at(columns, 0).id);

    const response = await owner.http
      .patch(`/boards/${board.id}/cards/${card.id}`)
      .send({ expectedVersion: card.version });

    expect(response.status).toBe(400);
  });

  it('moves a card inside its column to the front, naming the neighbour', async () => {
    const { board, columns } = await newBoardWithColumns([null]);
    const column = at(columns, 0);
    const first = await createCard(owner.http, board.id, column.id);
    const second = await createCard(owner.http, board.id, column.id);

    const response = await owner.http
      .post(`/boards/${board.id}/cards/${second.id}/move`)
      .send({ toColumnId: column.id, beforeCardId: first.id, expectedVersion: second.version });

    expect(response.status).toBe(200);
    expect(cardSchema.parse(response.body).version).toBe(second.version + 1);
    expect(await cardOrder(board.id, column.id)).toEqual([second.id, first.id]);
  });

  it('moves a card to another column between two neighbours', async () => {
    const { board, columns } = await newBoardWithColumns([null, null]);
    const [source, target] = [at(columns, 0), at(columns, 1)];
    const moved = await createCard(owner.http, board.id, source.id, { title: 'Переносимая' });
    const upper = await createCard(owner.http, board.id, target.id, { title: 'Верх' });
    const lower = await createCard(owner.http, board.id, target.id, { title: 'Низ' });

    const response = await owner.http.post(`/boards/${board.id}/cards/${moved.id}/move`).send({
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
    const resident = await createCard(owner.http, board.id, limited.id);
    const visitor = await createCard(owner.http, board.id, source.id);

    const rejected = await owner.http
      .post(`/boards/${board.id}/cards/${visitor.id}/move`)
      .send({ toColumnId: limited.id, expectedVersion: visitor.version });
    const reordered = await owner.http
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
    const card = await createCard(owner.http, board.id, at(columns, 0).id);

    const response = await owner.http
      .post(`/boards/${board.id}/cards/${card.id}/move`)
      .send({ toColumnId: at(columns, 1).id, expectedVersion: card.version + 5 });

    expect(response.status).toBe(409);
    expect(apiErrorBodySchema.parse(response.body).error.code).toBe('VERSION_CONFLICT');
  });

  it('answers 422 INVALID_POSITION when the neighbour is not in the target column', async () => {
    const { board, columns } = await newBoardWithColumns([null, null]);
    const [source, target] = [at(columns, 0), at(columns, 1)];
    const card = await createCard(owner.http, board.id, source.id);
    const stranger = await createCard(owner.http, board.id, source.id);

    const response = await owner.http
      .post(`/boards/${board.id}/cards/${card.id}/move`)
      .send({ toColumnId: target.id, afterCardId: stranger.id, expectedVersion: card.version });

    expect(response.status).toBe(422);
    expect(apiErrorBodySchema.parse(response.body).error.code).toBe('INVALID_POSITION');
  });

  it('archives a card on delete: 204, hidden from reads, row and history kept', async () => {
    const { board, columns } = await newBoardWithColumns([null]);
    const card = await createCard(owner.http, board.id, at(columns, 0).id);
    const path = `/boards/${board.id}/cards/${card.id}`;

    const deleted = await owner.http.delete(path);

    expect(deleted.status).toBe(204);
    expect((await owner.http.get(path)).status).toBe(404);
    expect(await cardOrder(board.id, at(columns, 0).id)).toEqual([]);
    const row = await api.prisma.card.findUniqueOrThrow({ where: { id: card.id } });
    expect(row.archivedAt).not.toBeNull();
    expect(await api.prisma.cardEvent.count({ where: { cardId: card.id } })).toBeGreaterThan(0);
    expect((await owner.http.delete(path)).status).toBe(404);
  });

  it('records created, updated and moved in the card history, oldest first', async () => {
    const { board, columns } = await newBoardWithColumns([null, null]);
    const card = await createCard(owner.http, board.id, at(columns, 0).id);
    const path = `/boards/${board.id}/cards/${card.id}`;
    const updated = cardSchema.parse(
      (await owner.http.patch(path).send({ title: 'Правка', expectedVersion: 1 })).body,
    );
    await owner.http
      .post(`${path}/move`)
      .send({ toColumnId: at(columns, 1).id, expectedVersion: updated.version });

    const response = await owner.http.get(`${path}/events`);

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

  it('records who created, updated and moved a card as the actor of each event', async () => {
    const { board, columns } = await newBoardWithColumns([null, null]);
    const editor = await workspace.addMember('member');
    const card = await createCard(owner.http, board.id, at(columns, 0).id);
    const path = `/boards/${board.id}/cards/${card.id}`;
    await editor.http.patch(path).send({ title: 'Правка', expectedVersion: 1 });
    await editor.http
      .post(`${path}/move`)
      .send({ toColumnId: at(columns, 1).id, expectedVersion: 2 });

    const page = cardEventsPageSchema.parse((await owner.http.get(`${path}/events`)).body);

    expect(page.items.map((event) => [event.type, event.actorId])).toEqual([
      ['created', owner.userId],
      ['updated', editor.userId],
      ['moved', editor.userId],
    ]);
  });

  it('pages the card history with a cursor', async () => {
    const { board, columns } = await newBoardWithColumns([null, null]);
    const card = await createCard(owner.http, board.id, at(columns, 0).id);
    const path = `/boards/${board.id}/cards/${card.id}`;
    await owner.http.patch(path).send({ title: 'Правка', expectedVersion: 1 });
    await owner.http
      .post(`${path}/move`)
      .send({ toColumnId: at(columns, 1).id, expectedVersion: 2 });

    const first = cardEventsPageSchema.parse((await owner.http.get(`${path}/events?limit=2`)).body);
    const second = cardEventsPageSchema.parse(
      (await owner.http.get(`${path}/events?limit=2&cursor=${first.nextCursor ?? ''}`)).body,
    );

    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
    expect(second.items.map((event) => event.type)).toEqual(['moved']);
    expect(second.nextCursor).toBeNull();
  });

  it('bounds a history page at the maximum limit and offers the next cursor', async () => {
    const { board, columns } = await newBoardWithColumns([null]);
    const card = await createCard(owner.http, board.id, at(columns, 0).id);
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
      (await owner.http.get(`${path}?limit=${String(CARD_HISTORY_MAX_LIMIT)}`)).body,
    );
    const rest = cardEventsPageSchema.parse(
      (
        await owner.http.get(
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

    const response = await owner.http.get(`/boards/${board.id}/cards/${randomUUID()}/events`);

    expect(response.status).toBe(404);
  });
});

describe('Cards: assignee, labels and key (e2e)', () => {
  let api: ApiTestApp;
  let workspace: TestWorkspace;
  let foreign: TestWorkspace;
  let owner: TestMember;
  let teammate: TestMember;
  let boardId: string;
  let columnId: string;

  beforeAll(async () => {
    api = await createApiTestApp();
    workspace = await seedWorkspace(api);
    foreign = await seedWorkspace(api);
    owner = workspace.owner;
    teammate = await workspace.addMember('member');
    const board = await createBoard(owner.http, workspace.projectId);
    boardId = board.id;
    columnId = (await createColumn(owner.http, boardId)).id;
  });

  afterAll(async () => {
    await api.app.close();
  });

  async function readCard(cardId: string) {
    const response = await owner.http.get(`/boards/${boardId}/cards/${cardId}`);
    expect(response.status).toBe(200);
    return cardSchema.parse(response.body);
  }

  async function countCardsOnBoard(): Promise<number> {
    const response = await owner.http.get(`/boards/${boardId}`);
    return boardViewSchema.parse(response.body).cards.length;
  }

  it('creates a card with an assignee and labels and shows them on read and on the board', async () => {
    const created = await createCard(owner.http, boardId, columnId, {
      assigneeId: teammate.userId,
      labels: [' backend ', 'срочно'],
    });

    expect(created).toMatchObject({ assigneeId: teammate.userId, labels: ['backend', 'срочно'] });
    expect(await readCard(created.id)).toEqual(created);
    const board = boardViewSchema.parse((await owner.http.get(`/boards/${boardId}`)).body);
    expect(board.cards.find((card) => card.id === created.id)).toEqual(created);
  });

  it('creates a card without an assignee and labels as unassigned and unlabelled', async () => {
    const created = await createCard(owner.http, boardId, columnId);

    expect(created).toMatchObject({ assigneeId: null, labels: [] });
  });

  it('issues consecutive numbers and keys of the project, across the boards of the project', async () => {
    const otherBoard = await createBoard(owner.http, workspace.projectId, 'Вторая');
    const otherColumn = await createColumn(owner.http, otherBoard.id);

    const first = await createCard(owner.http, boardId, columnId);
    const second = await createCard(owner.http, otherBoard.id, otherColumn.id);

    expect(second.number).toBe(first.number + 1);
    expect([first.key, second.key]).toEqual([
      `E2E-${String(first.number)}`,
      `E2E-${String(second.number)}`,
    ]);
  });

  it('keeps the key through update and move', async () => {
    const created = await createCard(owner.http, boardId, columnId);
    const target = await createColumn(owner.http, boardId);

    const updated = await owner.http
      .patch(`/boards/${boardId}/cards/${created.id}`)
      .send({ title: 'Новое имя', expectedVersion: 1 });
    const moved = await owner.http
      .post(`/boards/${boardId}/cards/${created.id}/move`)
      .send({ toColumnId: target.id, expectedVersion: 2 });

    expect(cardSchema.parse(updated.body)).toMatchObject({
      key: created.key,
      number: created.number,
    });
    expect(cardSchema.parse(moved.body)).toMatchObject({
      key: created.key,
      number: created.number,
    });
  });

  it('gives parallel creations different numbers without gaps', async () => {
    const workspaceForRace = await seedWorkspace(api);
    const raceBoard = await createBoard(workspaceForRace.owner.http, workspaceForRace.projectId);
    const raceColumn = await createColumn(workspaceForRace.owner.http, raceBoard.id);

    const cards = await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        createCard(workspaceForRace.owner.http, raceBoard.id, raceColumn.id, {
          title: `Параллельная ${String(index)}`,
        }),
      ),
    );

    expect(cards.map((card) => card.number).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 12 }, (_, index) => index + 1),
    );
  });

  it('does not reuse the number of an archived card', async () => {
    const dropped = await createCard(owner.http, boardId, columnId);
    await owner.http.delete(`/boards/${boardId}/cards/${dropped.id}`).expect(204);

    const next = await createCard(owner.http, boardId, columnId);

    expect(next.number).toBeGreaterThan(dropped.number);
  });

  it('assigns, reassigns and clears the assignee with PATCH', async () => {
    const created = await createCard(owner.http, boardId, columnId);

    const assigned = await owner.http
      .patch(`/boards/${boardId}/cards/${created.id}`)
      .send({ assigneeId: teammate.userId, expectedVersion: 1 });
    const cleared = await owner.http
      .patch(`/boards/${boardId}/cards/${created.id}`)
      .send({ assigneeId: null, expectedVersion: 2 });

    expect(cardSchema.parse(assigned.body)).toMatchObject({
      assigneeId: teammate.userId,
      version: 2,
    });
    expect(cardSchema.parse(cleared.body)).toMatchObject({ assigneeId: null, version: 3 });
  });

  it('replaces and clears the labels with PATCH and leaves the assignee alone', async () => {
    const created = await createCard(owner.http, boardId, columnId, {
      assigneeId: teammate.userId,
      labels: ['a'],
    });

    const replaced = await owner.http
      .patch(`/boards/${boardId}/cards/${created.id}`)
      .send({ labels: ['b', 'c'], expectedVersion: 1 });
    const cleared = await owner.http
      .patch(`/boards/${boardId}/cards/${created.id}`)
      .send({ labels: [], expectedVersion: 2 });

    expect(cardSchema.parse(replaced.body)).toMatchObject({
      labels: ['b', 'c'],
      assigneeId: teammate.userId,
    });
    expect(cardSchema.parse(cleared.body)).toMatchObject({
      labels: [],
      assigneeId: teammate.userId,
    });
  });

  it('records only the names of the changed fields in the card history', async () => {
    const created = await createCard(owner.http, boardId, columnId);
    await owner.http
      .patch(`/boards/${boardId}/cards/${created.id}`)
      .send({ assigneeId: teammate.userId, labels: ['секретная-метка'], expectedVersion: 1 })
      .expect(200);

    const history = await owner.http.get(`/boards/${boardId}/cards/${created.id}/events`);

    expect(history.status).toBe(200);
    expect(history.text).toContain('assigneeId');
    expect(history.text).not.toContain('секретная-метка');
    expect(history.text).not.toContain(teammate.userId);
  });

  describe('an assignee of another organization (C10)', () => {
    it('is refused on PATCH with 404 and the card stays as it was', async () => {
      const created = await createCard(owner.http, boardId, columnId, { labels: ['keep'] });

      const response = await owner.http
        .patch(`/boards/${boardId}/cards/${created.id}`)
        .send({ assigneeId: foreign.owner.userId, labels: ['changed'], expectedVersion: 1 });

      expect(response.status).toBe(404);
      expect(errorCodeOf(response.body)).toBe('NOT_FOUND');
      expect(await readCard(created.id)).toEqual(created);
    });

    it('is refused on create with 404 and no card appears', async () => {
      const before = await countCardsOnBoard();

      const response = await owner.http.post(`/boards/${boardId}/cards`).send({
        columnId,
        title: 'Чужой исполнитель',
        description: '',
        assigneeId: foreign.owner.userId,
      });

      expect(response.status).toBe(404);
      expect(await countCardsOnBoard()).toBe(before);
    });

    it('looks the same as an assignee that does not exist at all', async () => {
      const created = await createCard(owner.http, boardId, columnId);

      const missing = await owner.http
        .patch(`/boards/${boardId}/cards/${created.id}`)
        .send({ assigneeId: randomUUID(), expectedVersion: 1 });
      const foreignUser = await owner.http
        .patch(`/boards/${boardId}/cards/${created.id}`)
        .send({ assigneeId: foreign.owner.userId, expectedVersion: 1 });

      expect(missing.status).toBe(404);
      expect(missing.body).toEqual(foreignUser.body);
    });
  });

  describe('labels out of bounds (C10)', () => {
    const tooMany = Array.from({ length: 11 }, (_, index) => `l${String(index)}`);

    it.each([
      ['eleven labels', tooMany],
      ['a label of 33 characters', ['x'.repeat(33)]],
      ['a label with U+0000', ['a\u0000b']],
      ['a blank label', ['   ']],
      ['repeated labels', ['bug', 'bug']],
      ['a label that is not a string', [42]],
    ])(
      'rejects %s on create with 400, stores nothing and does not fail with 500',
      async (_name, labels) => {
        const before = await countCardsOnBoard();

        const response = await owner.http
          .post(`/boards/${boardId}/cards`)
          .send({ columnId, title: 'Метки', description: '', labels });

        expect(response.status).toBe(400);
        expect(errorCodeOf(response.body)).toBe('VALIDATION_FAILED');
        expect(await countCardsOnBoard()).toBe(before);
      },
    );

    it.each([
      ['eleven labels', tooMany],
      ['a label of 33 characters', ['x'.repeat(33)]],
      ['a label with U+0000', ['a\u0000b']],
      ['repeated labels', ['bug', 'bug']],
    ])('rejects %s on PATCH with 400 and leaves the card as it was', async (_name, labels) => {
      const created = await createCard(owner.http, boardId, columnId, { labels: ['keep'] });

      const response = await owner.http
        .patch(`/boards/${boardId}/cards/${created.id}`)
        .send({ labels, expectedVersion: 1 });

      expect(response.status).toBe(400);
      expect(await readCard(created.id)).toEqual(created);
    });

    it('accepts ten labels of 32 characters', async () => {
      const labels = Array.from({ length: 10 }, (_, index) => String(index).padEnd(32, 'я'));

      const created = await createCard(owner.http, boardId, columnId, { labels });

      expect(created.labels).toEqual(labels);
    });

    it('rejects an assignee that is not a uuid with 400', async () => {
      const response = await owner.http
        .post(`/boards/${boardId}/cards`)
        .send({ columnId, title: 'К', description: '', assigneeId: 'me' });

      expect(response.status).toBe(400);
    });
  });

  it('lets a viewer read the assignee and labels but not change them', async () => {
    const viewer = await workspace.addMember('viewer');
    const created = await createCard(owner.http, boardId, columnId, {
      assigneeId: teammate.userId,
      labels: ['bug'],
    });

    const read = await viewer.http.get(`/boards/${boardId}/cards/${created.id}`);
    const write = await viewer.http
      .patch(`/boards/${boardId}/cards/${created.id}`)
      .send({ assigneeId: null, expectedVersion: 1 });

    expect(cardSchema.parse(read.body)).toMatchObject({ assigneeId: teammate.userId });
    expect(write.status).toBe(403);
  });

  it('answers 404 for the assignee of a user removed from the organization', async () => {
    const leaver = await workspace.addMember('member');
    await api.prisma.membership.deleteMany({
      where: { organizationId: workspace.organizationId, userId: leaver.userId },
    });
    const created = await createCard(owner.http, boardId, columnId);

    const response = await owner.http
      .patch(`/boards/${boardId}/cards/${created.id}`)
      .send({ assigneeId: leaver.userId, expectedVersion: 1 });

    expect(response.status).toBe(404);
  });
});

describe('Card events over Socket.IO (e2e)', () => {
  let api: ApiTestApp;
  let workspace: TestWorkspace;
  const clients: TestClient[] = [];

  beforeAll(async () => {
    api = await createApiTestApp({ listen: true });
    workspace = await seedWorkspace(api);
  });

  afterAll(async () => {
    for (const client of clients) client.close();
    await api.app.close();
  });

  it('records the user of the socket as the actor of a move', async () => {
    const board = await createBoard(workspace.owner.http, workspace.projectId);
    const todo = await createColumn(workspace.owner.http, board.id);
    const done = await createColumn(workspace.owner.http, board.id, { afterColumnId: todo.id });
    const card = await createCard(workspace.owner.http, board.id, todo.id);
    const mover = await workspace.addMember('member');
    const client = await TestClient.connected(baseUrlOf(api), mover.accessToken);
    clients.push(client);
    const version = REALTIME_SCHEMA_VERSION;
    await client.intent('room.join', { v: version, room: { kind: 'board', id: board.id } });

    const ack = await client.intent('card.move', {
      v: version,
      boardId: board.id,
      cardId: card.id,
      toColumnId: done.id,
      expectedVersion: card.version,
    });

    expect(ack.ok).toBe(true);
    const page = cardEventsPageSchema.parse(
      (await workspace.owner.http.get(`/boards/${board.id}/cards/${card.id}/events`)).body,
    );
    expect(page.items.map((event) => [event.type, event.actorId])).toEqual([
      ['created', workspace.owner.userId],
      ['moved', mover.userId],
    ]);
  });
});
