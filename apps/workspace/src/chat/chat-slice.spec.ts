import { uuid } from '../test/board-fixtures';
import {
  CHANNEL_GENERAL,
  CHANNEL_RELEASE,
  makeChannel,
  makeMessage,
  messagesRange,
} from '../test/chat-fixtures';
import {
  channelActivity,
  channelOpened,
  channelsLoaded,
  chatSlice,
  historyLoaded,
  messageFailed,
  messageQueued,
  messageReceived,
  messageRetrying,
  readAcknowledged,
  timelineRequested,
} from './chat-slice';
import { type ChatState, type OutboxEntry } from './chat-state';

const reduce = (
  state: ChatState | undefined,
  ...actions: Parameters<typeof chatSlice.reducer>[1][]
) => actions.reduce((current, action) => chatSlice.reducer(current, action), state);

function entry(overrides: Partial<OutboxEntry> = {}): OutboxEntry {
  return {
    clientMessageId: uuid(7001),
    channelId: CHANNEL_RELEASE,
    body: 'Привет',
    mentions: [],
    cardIds: [],
    createdAt: '2026-11-30T10:00:00.000Z',
    status: 'pending',
    errorMessage: null,
    ...overrides,
  };
}

const ready = (items: ReturnType<typeof messagesRange>, hasMore = false) => [
  timelineRequested(CHANNEL_RELEASE),
  historyLoaded({ channelId: CHANNEL_RELEASE, direction: 'latest', items, hasMore }),
];

describe('chatSlice: каналы и бейджи', () => {
  const channels = channelsLoaded([
    makeChannel(CHANNEL_RELEASE, 'релиз', { lastSeq: 4, unread: 1 }),
    makeChannel(CHANNEL_GENERAL, 'общий', { lastSeq: 2 }),
  ]);

  it('растит непрочитанные и упоминания неоткрытого канала по сигналу', () => {
    const state = reduce(
      undefined,
      channels,
      channelActivity({ channelId: CHANNEL_GENERAL, seq: 3, isMention: true }),
    );

    expect(state?.channels[CHANNEL_GENERAL]).toMatchObject({
      lastSeq: 3,
      unread: 1,
      mentionCount: 1,
    });
  });

  it('считает пропущенные сообщения по разнице seq', () => {
    const state = reduce(
      undefined,
      channels,
      channelActivity({ channelId: CHANNEL_GENERAL, seq: 5, isMention: false }),
    );

    expect(state?.channels[CHANNEL_GENERAL]).toMatchObject({
      lastSeq: 5,
      unread: 3,
      mentionCount: 0,
    });
  });

  it('игнорирует повторный и устаревший сигнал', () => {
    const state = reduce(
      undefined,
      channels,
      channelActivity({ channelId: CHANNEL_GENERAL, seq: 2, isMention: true }),
    );

    expect(state?.channels[CHANNEL_GENERAL]).toMatchObject({
      lastSeq: 2,
      unread: 0,
      mentionCount: 0,
    });
  });

  it('не трогает бейдж открытого канала', () => {
    const state = reduce(
      undefined,
      channels,
      channelOpened(CHANNEL_GENERAL),
      channelActivity({ channelId: CHANNEL_GENERAL, seq: 3, isMention: true }),
    );

    expect(state?.channels[CHANNEL_GENERAL]).toMatchObject({ lastSeq: 2, unread: 0 });
  });

  it('запоминает границу «Новых» при открытии канала с непрочитанными', () => {
    const state = reduce(undefined, channels, channelOpened(CHANNEL_RELEASE));

    expect(state?.dividerAfterSeq[CHANNEL_RELEASE]).toBe(3);
  });

  it('сбрасывает непрочитанные и упоминания, когда прочитано всё, и не растит их обратно', () => {
    const state = reduce(
      undefined,
      channelsLoaded([
        makeChannel(CHANNEL_RELEASE, 'релиз', { lastSeq: 4, unread: 3, mentionCount: 1 }),
      ]),
      readAcknowledged({ channelId: CHANNEL_RELEASE, lastReadSeq: 3 }),
    );
    expect(state?.channels[CHANNEL_RELEASE]).toMatchObject({ unread: 1, mentionCount: 1 });

    const all = reduce(state, readAcknowledged({ channelId: CHANNEL_RELEASE, lastReadSeq: 4 }));
    expect(all?.channels[CHANNEL_RELEASE]).toMatchObject({ unread: 0, mentionCount: 0 });
    const back = reduce(all, readAcknowledged({ channelId: CHANNEL_RELEASE, lastReadSeq: 1 }));
    expect(back?.channels[CHANNEL_RELEASE]).toMatchObject({ unread: 0 });
  });
});

describe('chatSlice: лента', () => {
  it('последняя страница заменяет ленту, «до» и «после» достраивают её с краёв', () => {
    const state = reduce(
      undefined,
      ...ready(messagesRange(CHANNEL_RELEASE, 5, 7), true),
      historyLoaded({
        channelId: CHANNEL_RELEASE,
        direction: 'before',
        items: messagesRange(CHANNEL_RELEASE, 3, 4),
        hasMore: false,
      }),
      historyLoaded({
        channelId: CHANNEL_RELEASE,
        direction: 'after',
        items: messagesRange(CHANNEL_RELEASE, 8, 9),
        hasMore: true,
      }),
    );

    const timeline = state?.timelines[CHANNEL_RELEASE];
    expect(timeline?.messages.map((message) => message.seq)).toEqual([3, 4, 5, 6, 7, 8, 9]);
    expect(timeline?.hasMoreBefore).toBe(false);
  });

  it('добавляет живое сообщение только если оно идёт следующим по seq', () => {
    const base = reduce(undefined, ...ready(messagesRange(CHANNEL_RELEASE, 1, 3)));

    const next = reduce(base, messageReceived(makeMessage(CHANNEL_RELEASE, 4)));
    const gap = reduce(base, messageReceived(makeMessage(CHANNEL_RELEASE, 6)));
    const repeat = reduce(base, messageReceived(makeMessage(CHANNEL_RELEASE, 3)));

    expect(next?.timelines[CHANNEL_RELEASE]?.messages).toHaveLength(4);
    expect(gap?.timelines[CHANNEL_RELEASE]?.messages).toHaveLength(3);
    expect(repeat?.timelines[CHANNEL_RELEASE]?.messages).toHaveLength(3);
  });

  it('первое сообщение пустой ленты — seq 1', () => {
    const base = reduce(undefined, ...ready([]));

    const state = reduce(base, messageReceived(makeMessage(CHANNEL_RELEASE, 1)));

    expect(state?.timelines[CHANNEL_RELEASE]?.messages).toHaveLength(1);
  });

  it('убирает из исходящих сообщение с тем же clientMessageId', () => {
    const state = reduce(
      undefined,
      ...ready(messagesRange(CHANNEL_RELEASE, 1, 3)),
      messageQueued(entry({ clientMessageId: uuid(6004) })),
      messageQueued(entry({ clientMessageId: uuid(7002) })),
      messageReceived(makeMessage(CHANNEL_RELEASE, 4)),
    );

    expect(state?.outbox.map((item) => item.clientMessageId)).toEqual([uuid(7002)]);
  });
});

describe('chatSlice: исходящие', () => {
  it('ожидание → неотправлено → снова ожидание', () => {
    const failed = reduce(
      undefined,
      messageQueued(entry()),
      messageFailed({ clientMessageId: uuid(7001), error: 'Нет связи' }),
    );
    expect(failed?.outbox[0]).toMatchObject({ status: 'failed', errorMessage: 'Нет связи' });

    const retried = reduce(failed, messageRetrying(uuid(7001)));
    expect(retried?.outbox[0]).toMatchObject({ status: 'pending', errorMessage: null });
  });

  it('держит порядок создания', () => {
    const state = reduce(
      undefined,
      messageQueued(entry({ clientMessageId: uuid(7001) })),
      messageQueued(entry({ clientMessageId: uuid(7002) })),
    );

    expect(state?.outbox.map((item) => item.clientMessageId)).toEqual([uuid(7001), uuid(7002)]);
  });
});
