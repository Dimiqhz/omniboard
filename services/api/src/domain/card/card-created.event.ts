export class CardCreated {
  constructor(
    readonly boardId: string,
    readonly cardId: string,
    readonly columnId: string,
  ) {}
}
