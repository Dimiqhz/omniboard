import {
  boardSchema,
  cardSchema,
  columnSchema,
  type Board,
  type Card,
  type Column,
} from '@omniboard/contracts';
import type { z } from 'zod';
import type { TestAgent } from './workspace-fixtures.js';

const CREATED = 201;

async function postCreated<Schema extends z.ZodType>(
  http: TestAgent,
  path: string,
  body: object,
  schema: Schema,
): Promise<z.output<Schema>> {
  const response = await http.post(path).send(body);
  if (response.status !== CREATED) {
    throw new Error(
      `POST ${path} answered ${String(response.status)}, expected ${String(CREATED)}`,
    );
  }
  return schema.parse(response.body);
}

export function createBoard(http: TestAgent, projectId: string, name = 'Доска'): Promise<Board> {
  return postCreated(http, `/projects/${projectId}/boards`, { name }, boardSchema);
}

export function createColumn(
  http: TestAgent,
  boardId: string,
  fields: { name?: string; wipLimit?: number | null; afterColumnId?: string } = {},
): Promise<Column> {
  return postCreated(
    http,
    `/boards/${boardId}/columns`,
    { name: 'Колонка', wipLimit: null, ...fields },
    columnSchema,
  );
}

export function createCard(
  http: TestAgent,
  boardId: string,
  columnId: string,
  fields: {
    title?: string;
    description?: string;
    assigneeId?: string | null;
    labels?: string[];
    afterCardId?: string;
    beforeCardId?: string;
  } = {},
): Promise<Card> {
  return postCreated(
    http,
    `/boards/${boardId}/cards`,
    { columnId, title: 'Карточка', description: '', ...fields },
    cardSchema,
  );
}
