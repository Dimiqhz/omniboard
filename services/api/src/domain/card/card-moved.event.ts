export class CardMoved {
  constructor(
    readonly boardId: string,
    readonly cardId: string,
    readonly fromColumnId: string,
    readonly toColumnId: string,
  ) {}
}
