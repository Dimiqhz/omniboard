export class CardUpdated {
  constructor(
    readonly boardId: string,
    readonly cardId: string,
    readonly changedFields: readonly string[],
  ) {}
}
