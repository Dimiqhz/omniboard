import type { Server } from 'node:http';
import {
  boardSchema,
  cardSchema,
  columnSchema,
  type Board,
  type Card,
  type Column,
} from '@omniboard/contracts';
import request from 'supertest';
import type { z } from 'zod';

const CREATED = 201;

async function postCreated<Schema extends z.ZodType>(
  server: Server,
  path: string,
  body: object,
  schema: Schema,
): Promise<z.output<Schema>> {
  const response = await request(server).post(path).send(body);
  if (response.status !== CREATED) {
    throw new Error(
      `POST ${path} answered ${String(response.status)}, expected ${String(CREATED)}`,
    );
  }
  return schema.parse(response.body);
}

export function createBoard(server: Server, projectId: string, name = 'Доска'): Promise<Board> {
  return postCreated(server, `/projects/${projectId}/boards`, { name }, boardSchema);
}

export function createColumn(
  server: Server,
  boardId: string,
  fields: { name?: string; wipLimit?: number | null; afterColumnId?: string } = {},
): Promise<Column> {
  return postCreated(
    server,
    `/boards/${boardId}/columns`,
    { name: 'Колонка', wipLimit: null, ...fields },
    columnSchema,
  );
}

export function createCard(
  server: Server,
  boardId: string,
  columnId: string,
  fields: {
    title?: string;
    description?: string;
    afterCardId?: string;
    beforeCardId?: string;
  } = {},
): Promise<Card> {
  return postCreated(
    server,
    `/boards/${boardId}/cards`,
    { columnId, title: 'Карточка', description: '', ...fields },
    cardSchema,
  );
}
