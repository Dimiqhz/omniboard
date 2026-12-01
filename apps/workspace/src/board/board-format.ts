/** Abbreviates the second word of a display name to its initial; a single word is unchanged. */
export function shortName(displayName: string): string {
  const [first, second] = displayName.split(/\s+/u).filter((word) => word !== '');
  if (first === undefined) return '';
  const initial = second === undefined ? undefined : Array.from(second)[0];
  return initial === undefined ? first : `${first} ${initial.toLocaleUpperCase('ru')}.`;
}

/** Column counter label: the card count, plus the WIP limit if one is set. */
export function formatColumnCount(count: number, wipLimit: number | null): string {
  return wipLimit === null ? String(count) : `${String(count)} из ${String(wipLimit)}`;
}

/**
 * A column is over its limit when it has more cards than the limit, which may have been lowered
 * afterwards.
 */
export function isOverWipLimit(count: number, wipLimit: number | null): boolean {
  return wipLimit !== null && count > wipLimit;
}
