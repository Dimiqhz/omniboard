import type { ProjectMember } from '@omniboard/contracts';
import { Button } from '../shared/ui/button';
import {
  hasActiveFilters,
  NO_FILTERS,
  SEARCH_QUERY_MAX_LENGTH,
  serializeFilters,
  type BoardFilters,
} from './board-filters';
import { replaceBoardSearch } from './board-url';
import './board-filters-bar.css';

export interface BoardFiltersBarProps {
  readonly filters: BoardFilters;
  readonly members: readonly ProjectMember[];
  readonly labels: readonly string[];
}

const ALL_VALUE = '';

/** Board filters (assignee, label, search by key and title), with state kept in the page URL. */
export function BoardFiltersBar({ filters, members, labels }: BoardFiltersBarProps) {
  const labelOptions =
    filters.label === null || labels.includes(filters.label) ? labels : [...labels, filters.label];
  const apply = (patch: Partial<BoardFilters>) => {
    replaceBoardSearch(serializeFilters({ ...filters, ...patch }));
  };

  return (
    <div className="ob-board-filters" role="search" aria-label="Фильтры доски">
      <label className="ob-board-filters__control">
        <span className="ob-board-filters__caption">Исполнитель</span>
        <select
          className="ob-board-filters__select"
          value={filters.assigneeId ?? ALL_VALUE}
          onChange={(event) => {
            apply({ assigneeId: event.target.value === ALL_VALUE ? null : event.target.value });
          }}
        >
          <option value={ALL_VALUE}>все</option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.displayName}
            </option>
          ))}
        </select>
      </label>
      <label className="ob-board-filters__control">
        <span className="ob-board-filters__caption">Метка</span>
        <select
          className="ob-board-filters__select"
          value={filters.label ?? ALL_VALUE}
          onChange={(event) => {
            apply({ label: event.target.value === ALL_VALUE ? null : event.target.value });
          }}
        >
          <option value={ALL_VALUE}>все</option>
          {labelOptions.map((label) => (
            <option key={label} value={label}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <input
        className="ob-board-filters__search"
        type="search"
        aria-label="Поиск по ключу и названию"
        placeholder="Ключ или название"
        maxLength={SEARCH_QUERY_MAX_LENGTH}
        value={filters.query}
        onChange={(event) => {
          apply({ query: event.target.value });
        }}
      />
      <Button
        variant="ghost"
        disabled={!hasActiveFilters(filters)}
        onClick={() => {
          replaceBoardSearch(serializeFilters(NO_FILTERS));
        }}
      >
        Сбросить
      </Button>
    </div>
  );
}
