import {
  boardViewSchema,
  cardSchema,
  currentUserProfileSchema,
  projectListResponseSchema,
  projectMembersResponseSchema,
  type Card,
  type CreateCardRequest,
  type MembershipSummary,
  type MoveCardRequest,
  type ProjectMember,
  type ProjectSummary,
  type UpdateCardRequest,
} from '@omniboard/contracts';
import { api } from '../store/api';
import type { AppDispatch } from '../store/store';
import {
  applyCardFromServer,
  applyOptimisticMove,
  applyOptimisticUpdate,
  normalizeBoard,
  type BoardState,
} from './board-state';
import { cardRequestFinished, cardRequestStarted } from './board-slice';

/**
 * A write with no server response within this time counts as failed, and the optimistic change is
 * rolled back.
 */
export const CARD_REQUEST_TIMEOUT_MS = 10_000;

export const boardApi = api.injectEndpoints({
  endpoints: (build) => ({
    // eslint-disable-next-line @typescript-eslint/no-invalid-void-type
    listProjects: build.query<ProjectSummary[], void>({
      query: () => '/projects',
      transformResponse: (raw: unknown) => projectListResponseSchema.parse(raw).items,
    }),
    // eslint-disable-next-line @typescript-eslint/no-invalid-void-type
    listMemberships: build.query<MembershipSummary[], void>({
      query: () => '/auth/me',
      transformResponse: (raw: unknown) => currentUserProfileSchema.parse(raw).memberships,
    }),
    listProjectMembers: build.query<ProjectMember[], string>({
      query: (projectId) => `/projects/${projectId}/members`,
      transformResponse: (raw: unknown) => projectMembersResponseSchema.parse(raw).items,
    }),
    getBoard: build.query<BoardState, string>({
      query: (boardId) => `/boards/${boardId}`,
      providesTags: (_result, _error, boardId) => [{ type: 'Board', id: boardId }],
      transformResponse: (raw: unknown) => normalizeBoard(boardViewSchema.parse(raw)),
    }),
  }),
});

export interface CreateCardArgs {
  readonly boardId: string;
  readonly request: CreateCardRequest;
}

export interface UpdateCardArgs {
  readonly boardId: string;
  readonly cardId: string;
  readonly request: UpdateCardRequest;
}

export interface MoveCardArgs {
  readonly boardId: string;
  readonly cardId: string;
  readonly request: MoveCardRequest;
  /** Temporary position in the destination column until the server responds. */
  readonly index: number;
}

interface OptimisticWrite {
  readonly dispatch: AppDispatch;
  readonly boardId: string;
  readonly cardId: string;
  readonly patch: { undo(): void };
  readonly queryFulfilled: Promise<{ data: Card }>;
}

async function settleWrite({ dispatch, boardId, cardId, patch, queryFulfilled }: OptimisticWrite) {
  dispatch(cardRequestStarted(cardId));
  try {
    const { data } = await queryFulfilled;
    dispatch(
      boardApi.util.updateQueryData('getBoard', boardId, (draft) => {
        applyCardFromServer(draft, data);
      }),
    );
  } catch {
    patch.undo();
    void dispatch(boardApi.endpoints.getBoard.initiate(boardId, { forceRefetch: true }));
  } finally {
    dispatch(cardRequestFinished(cardId));
  }
}

export const cardsApi = boardApi.injectEndpoints({
  endpoints: (build) => ({
    createCard: build.mutation<Card, CreateCardArgs>({
      query: ({ boardId, request }) => ({
        url: `/boards/${boardId}/cards`,
        method: 'POST',
        body: request,
        timeout: CARD_REQUEST_TIMEOUT_MS,
      }),
      transformResponse: (raw: unknown) => cardSchema.parse(raw),
      async onQueryStarted({ boardId }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            boardApi.util.updateQueryData('getBoard', boardId, (draft) => {
              applyCardFromServer(draft, data);
            }),
          );
        } catch {}
      },
    }),

    updateCard: build.mutation<Card, UpdateCardArgs>({
      query: ({ boardId, cardId, request }) => ({
        url: `/boards/${boardId}/cards/${cardId}`,
        method: 'PATCH',
        body: request,
        timeout: CARD_REQUEST_TIMEOUT_MS,
      }),
      transformResponse: (raw: unknown) => cardSchema.parse(raw),
      async onQueryStarted({ boardId, cardId, request }, { dispatch, queryFulfilled }) {
        const patch = dispatch(
          boardApi.util.updateQueryData('getBoard', boardId, (draft) => {
            applyOptimisticUpdate(draft, cardId, request);
          }),
        );
        await settleWrite({ dispatch, boardId, cardId, patch, queryFulfilled });
      },
    }),

    moveCard: build.mutation<Card, MoveCardArgs>({
      query: ({ boardId, cardId, request }) => ({
        url: `/boards/${boardId}/cards/${cardId}/move`,
        method: 'POST',
        body: request,
        timeout: CARD_REQUEST_TIMEOUT_MS,
      }),
      transformResponse: (raw: unknown) => cardSchema.parse(raw),
      async onQueryStarted({ boardId, cardId, request, index }, { dispatch, queryFulfilled }) {
        const patch = dispatch(
          boardApi.util.updateQueryData('getBoard', boardId, (draft) => {
            applyOptimisticMove(draft, cardId, request.toColumnId, index);
          }),
        );
        await settleWrite({ dispatch, boardId, cardId, patch, queryFulfilled });
      },
    }),
  }),
});

export const {
  useListProjectsQuery,
  useListMembershipsQuery,
  useListProjectMembersQuery,
  useGetBoardQuery,
} = boardApi;
export const { useCreateCardMutation, useUpdateCardMutation, useMoveCardMutation } = cardsApi;
