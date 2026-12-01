const MENTION_AT_CARET = /(?:^|\s)@([^\s@]*)$/u;

export interface MentionQuery {
  /** Position of `@` in the text. */
  readonly start: number;
  /** Text typed after `@`. */
  readonly text: string;
}

/** Finds an unfinished mention immediately before the caret, e.g. `hi @an|` yields `an`. */
export function findMentionQuery(value: string, caret: number): MentionQuery | null {
  const before = value.slice(0, caret);
  const match = MENTION_AT_CARET.exec(before);
  const text = match?.[1];
  if (text === undefined) return null;
  return { start: caret - text.length - 1, text };
}

/** Replaces the typed `@query` with `@Name ` and returns the new text and caret position. */
export function insertMention(
  value: string,
  query: MentionQuery,
  caret: number,
  name: string,
): { readonly value: string; readonly caret: number } {
  const inserted = `@${name} `;
  return {
    value: value.slice(0, query.start) + inserted + value.slice(caret),
    caret: query.start + inserted.length,
  };
}

/**
 * Inserts the token followed by a space at the caret, separating it from the preceding word with a
 * space.
 */
export function insertToken(
  value: string,
  caret: number,
  token: string,
): { readonly value: string; readonly caret: number } {
  const before = value.slice(0, caret);
  const separator = before === '' || /\s$/u.test(before) ? '' : ' ';
  const inserted = `${separator}${token} `;
  return { value: before + inserted + value.slice(caret), caret: caret + inserted.length };
}
