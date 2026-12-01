import { CARD_LABEL_MAX_LENGTH, type Card } from '@omniboard/contracts';

export const SEARCH_QUERY_MAX_LENGTH = 100;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface BoardFilters {
  readonly assigneeId: string | null;
  readonly label: string | null;
  readonly query: string;
}

export const NO_FILTERS: BoardFilters = { assigneeId: null, label: null, query: '' };

/** Parses filters from `?assignee=<uuid>&label=<label>&q=<search>`; invalid values are dropped. */
export function parseFilters(search: string): BoardFilters {
  const params = new URLSearchParams(search);
  const assignee = params.get('assignee');
  const label = params.get('label')?.trim() ?? '';
  const query = (params.get('q') ?? '').slice(0, SEARCH_QUERY_MAX_LENGTH);
  return {
    assigneeId: assignee !== null && UUID.test(assignee) ? assignee : null,
    label: label !== '' && label.length <= CARD_LABEL_MAX_LENGTH ? label : null,
    query,
  };
}

/**
 * The query string for the filters, empty if none is set. Leading and trailing search spaces matter
 * only while typing.
 */
export function serializeFilters(filters: BoardFilters): string {
  const params = new URLSearchParams();
  if (filters.assigneeId !== null) params.set('assignee', filters.assigneeId);
  if (filters.label !== null) params.set('label', filters.label);
  if (filters.query !== '') params.set('q', filters.query);
  const text = params.toString();
  return text === '' ? '' : `?${text}`;
}

export function hasActiveFilters(filters: BoardFilters): boolean {
  return filters.assigneeId !== null || filters.label !== null || filters.query.trim() !== '';
}

export function matchesFilters(card: Card, filters: BoardFilters): boolean {
  if (filters.assigneeId !== null && card.assigneeId !== filters.assigneeId) return false;
  if (filters.label !== null && !card.labels.includes(filters.label)) return false;
  const query = filters.query.trim().toLocaleLowerCase('ru');
  if (query === '') return true;
  return (
    card.title.toLocaleLowerCase('ru').includes(query) ||
    card.key.toLocaleLowerCase('ru').includes(query)
  );
}
