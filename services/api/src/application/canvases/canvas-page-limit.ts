import { CANVAS_PAGE_DEFAULT_LIMIT, CANVAS_PAGE_MAX_LIMIT } from '@omniboard/contracts';

/**
 * Applies the bounded page limit required by the read-model port; the boundary schema validates it
 * first.
 */
export function boundedPageLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isInteger(limit) || limit < 1) {
    return CANVAS_PAGE_DEFAULT_LIMIT;
  }
  return Math.min(limit, CANVAS_PAGE_MAX_LIMIT);
}
