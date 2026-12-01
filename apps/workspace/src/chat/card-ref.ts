/** A card referenced by a message: its key for the text and its board for the URL. */
export interface CardRef {
  readonly id: string;
  readonly boardId: string;
  readonly key: string;
  readonly title: string;
}
