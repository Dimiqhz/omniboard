import {
  boardSlice,
  cardRequestFinished,
  cardRequestStarted,
  selectIsCardPending,
} from './board-slice';

const reduce = boardSlice.reducer;

describe('board-slice', () => {
  it('отмечает карточку как ожидающую ответа и снимает отметку', () => {
    const started = reduce(undefined, cardRequestStarted('c1'));
    expect(selectIsCardPending({ board: started }, 'c1')).toBe(true);

    const finished = reduce(started, cardRequestFinished('c1'));
    expect(selectIsCardPending({ board: finished }, 'c1')).toBe(false);
  });

  it('повторный старт не дублирует запись, чужие карточки не затрагиваются', () => {
    let state = reduce(undefined, cardRequestStarted('c1'));
    state = reduce(state, cardRequestStarted('c1'));
    state = reduce(state, cardRequestStarted('c2'));
    state = reduce(state, cardRequestFinished('c1'));

    expect(state.pendingCardIds).toEqual(['c2']);
  });
});
