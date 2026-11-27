import { describe, expect, it } from 'vitest';

import { CARD_EVENT_TYPES, cardEventSchema } from './card-event.js';
import { cardEventsPageSchema } from './card-events-page.js';
import {
  CARD_HISTORY_CURSOR_MAX_LENGTH,
  CARD_HISTORY_DEFAULT_LIMIT,
  CARD_HISTORY_MAX_LIMIT,
  cardHistoryQuerySchema,
} from './card-history-query.js';

const event = {
  id: '5a7e1d93-2c48-4f60-a8b5-3d9c0e7f1624',
  cardId: 'c4d81f06-5e72-4a39-9b10-7f3a2e6d8c45',
  type: 'moved',
  fromColumnId: '9b2e4c70-1a35-4d86-b7f3-0c8e6a21d594',
  toColumnId: '3f1c8a52-7d4e-4b9a-8c61-2e5d9f0a7b34',
  actorId: null,
  changedFields: [],
  occurredAt: '2026-11-26T10:15:30.000Z',
};

describe('cardHistoryQuerySchema', () => {
  it('uses the default limit when none is given', () => {
    expect(cardHistoryQuerySchema.parse({})).toEqual({ limit: CARD_HISTORY_DEFAULT_LIMIT });
    expect(CARD_HISTORY_DEFAULT_LIMIT).toBe(50);
  });

  it('coerces a limit that arrives as a query string', () => {
    expect(cardHistoryQuerySchema.parse({ limit: '25' }).limit).toBe(25);
  });

  it('accepts the maximum limit', () => {
    expect(cardHistoryQuerySchema.parse({ limit: String(CARD_HISTORY_MAX_LIMIT) }).limit).toBe(100);
  });

  it('rejects a limit above the maximum', () => {
    expect(cardHistoryQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
    expect(cardHistoryQuerySchema.safeParse({ limit: CARD_HISTORY_MAX_LIMIT + 1 }).success).toBe(
      false,
    );
  });

  it.each(['0', '-1', '1.5', 'abc', ''])('rejects the limit %j', (limit) => {
    expect(cardHistoryQuerySchema.safeParse({ limit }).success).toBe(false);
  });

  it('accepts a cursor', () => {
    expect(cardHistoryQuerySchema.parse({ cursor: 'abc123' }).cursor).toBe('abc123');
  });

  it('rejects an empty cursor and a cursor over the maximum length', () => {
    expect(cardHistoryQuerySchema.safeParse({ cursor: '' }).success).toBe(false);
    const tooLong = 'c'.repeat(CARD_HISTORY_CURSOR_MAX_LENGTH + 1);
    expect(cardHistoryQuerySchema.safeParse({ cursor: tooLong }).success).toBe(false);
  });

  it('rejects unknown query parameters', () => {
    expect(cardHistoryQuerySchema.safeParse({ offset: '10' }).success).toBe(false);
  });
});

describe('cardEventSchema', () => {
  it('lists exactly created, updated, moved', () => {
    expect([...CARD_EVENT_TYPES]).toEqual(['created', 'updated', 'moved']);
  });

  it('accepts a moved event with a null actor', () => {
    expect(cardEventSchema.parse(event)).toEqual(event);
  });

  it('rejects an unknown event type', () => {
    expect(cardEventSchema.safeParse({ ...event, type: 'deleted' }).success).toBe(false);
  });

  it('rejects extra fields such as payload', () => {
    expect(cardEventSchema.safeParse({ ...event, payload: {} }).success).toBe(false);
  });

  it('rejects a timestamp that is not ISO 8601', () => {
    expect(cardEventSchema.safeParse({ ...event, occurredAt: 'yesterday' }).success).toBe(false);
  });
});

describe('cardEventsPageSchema', () => {
  it('accepts the last page with a null cursor', () => {
    const page = { items: [event], nextCursor: null };
    expect(cardEventsPageSchema.parse(page)).toEqual(page);
  });

  it('accepts a page with a next cursor', () => {
    expect(cardEventsPageSchema.safeParse({ items: [], nextCursor: 'next' }).success).toBe(true);
  });

  it('rejects a page without nextCursor', () => {
    expect(cardEventsPageSchema.safeParse({ items: [] }).success).toBe(false);
  });
});
