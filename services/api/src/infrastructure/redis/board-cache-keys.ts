/**
 * The generation key (`board:{id}:gen`) intentionally has no TTL: its loss would read as generation
 * 0 and revive still-live entries of old generations.
 */
export const BOARD_VIEW_TTL_SECONDS = 300;

const BOARD_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Digits only: the value becomes part of a key name, so arbitrary Redis content is rejected. */
const GENERATION_PATTERN = /^\d{1,15}$/;

export function isBoardId(value: string): boolean {
  return BOARD_ID_PATTERN.test(value);
}

export function isGeneration(value: string): boolean {
  return GENERATION_PATTERN.test(value);
}

/** Returns `null` for a non-UUID id: keys are built only from validated values. */
export function boardGenerationKey(boardId: string): string | null {
  return isBoardId(boardId) ? `board:${boardId}:gen` : null;
}

export function boardViewKey(boardId: string, generation: string): string | null {
  return isBoardId(boardId) && isGeneration(generation) ? `board:${boardId}:g${generation}` : null;
}
