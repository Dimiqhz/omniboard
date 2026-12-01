import { createSlice, type PayloadAction } from '@reduxjs/toolkit';

/**
 * Includes cards with a server request in flight, which cannot be moved or edited again until it
 * completes.
 */
export interface BoardSliceState {
  readonly pendingCardIds: readonly string[];
}

const initialState: BoardSliceState = { pendingCardIds: [] };

export const boardSlice = createSlice({
  name: 'board',
  initialState,
  reducers: {
    cardRequestStarted(state, action: PayloadAction<string>) {
      if (!state.pendingCardIds.includes(action.payload)) state.pendingCardIds.push(action.payload);
    },
    cardRequestFinished(state, action: PayloadAction<string>) {
      state.pendingCardIds = state.pendingCardIds.filter((id) => id !== action.payload);
    },
  },
  selectors: {
    selectIsCardPending: (state, cardId: string) => state.pendingCardIds.includes(cardId),
  },
});

export const { cardRequestStarted, cardRequestFinished } = boardSlice.actions;
export const { selectIsCardPending } = boardSlice.selectors;
