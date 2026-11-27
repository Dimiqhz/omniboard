export class CardDeleted {
  constructor(
    readonly boardId: string,
    readonly cardId: string,
    readonly columnId: string,
  ) {}
}
