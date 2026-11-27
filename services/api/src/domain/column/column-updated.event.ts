export class ColumnUpdated {
  constructor(
    readonly boardId: string,
    readonly columnId: string,
    readonly changedFields: readonly string[],
  ) {}
}
