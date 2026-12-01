import {
  channelListResponseSchema,
  channelSummarySchema,
  chatMessagesPageSchema,
  markChannelReadResponseSchema,
  type ChannelSummary,
  type ChatMessagesPage,
  type MarkChannelReadResponse,
} from '@omniboard/contracts';
import { api } from '../store/api';
import { channelsLoaded } from './chat-slice';

export interface ChatHistoryArgs {
  readonly channelId: string;
  /** Fetch the page older than this seq. */
  readonly before?: number;
  /** Fetch the page newer than this seq. */
  readonly after?: number;
}

export interface MarkReadArgs {
  readonly channelId: string;
  readonly seq: number;
}

export const chatApi = api.injectEndpoints({
  endpoints: (build) => ({
    listProjectChannels: build.query<ChannelSummary[], string>({
      query: (projectId) => `/projects/${projectId}/channels`,
      providesTags: ['Channels'],
      transformResponse: (raw: unknown) => channelListResponseSchema.parse(raw).items,
      async onQueryStarted(_projectId, { dispatch, queryFulfilled }) {
        try {
          dispatch(channelsLoaded((await queryFulfilled).data));
        } catch {}
      },
    }),
    // eslint-disable-next-line @typescript-eslint/no-invalid-void-type
    listDirectChannels: build.query<ChannelSummary[], void>({
      query: () => '/channels/direct',
      providesTags: ['Channels'],
      transformResponse: (raw: unknown) => channelListResponseSchema.parse(raw).items,
      async onQueryStarted(_argument, { dispatch, queryFulfilled }) {
        try {
          dispatch(channelsLoaded((await queryFulfilled).data));
        } catch {}
      },
    }),
    openDirectChannel: build.mutation<ChannelSummary, string>({
      query: (userId) => ({ url: '/channels/direct', method: 'POST', body: { userId } }),
      transformResponse: (raw: unknown) => channelSummarySchema.parse(raw),
      async onQueryStarted(_userId, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(channelsLoaded([data]));
          dispatch(
            chatApi.util.updateQueryData('listDirectChannels', undefined, (draft) => {
              if (!draft.some((channel) => channel.id === data.id)) draft.push(data);
            }),
          );
        } catch {}
      },
    }),
    getChatHistory: build.query<ChatMessagesPage, ChatHistoryArgs>({
      query: ({ channelId, before, after }) => ({
        url: `/channels/${channelId}/messages`,
        params: {
          ...(before === undefined ? {} : { before }),
          ...(after === undefined ? {} : { after }),
        },
      }),
      keepUnusedDataFor: 0,
      transformResponse: (raw: unknown) => chatMessagesPageSchema.parse(raw),
    }),
    markChannelRead: build.mutation<MarkChannelReadResponse, MarkReadArgs>({
      query: ({ channelId, seq }) => ({
        url: `/channels/${channelId}/read`,
        method: 'POST',
        body: { seq },
      }),
      transformResponse: (raw: unknown) => markChannelReadResponseSchema.parse(raw),
    }),
  }),
});

export const {
  useListProjectChannelsQuery,
  useListDirectChannelsQuery,
  useOpenDirectChannelMutation,
} = chatApi;
