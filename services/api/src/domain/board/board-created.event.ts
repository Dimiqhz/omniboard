export class BoardCreated {
  constructor(
    readonly boardId: string,
    readonly projectId: string,
    readonly name: string,
  ) {}
}
