import type { ChatMessage } from '@omniboard/contracts';
import { uuid } from '../test/board-fixtures';
import { createChatWorld } from '../test/chat-harness';
import {
  CHANNEL_RELEASE,
  MEMBER_TIMUR,
  SELF_ID,
  chatActivityEvent,
  chatMessageEvent,
  chatTypingEvent,
  makeChannel,
  makeMessage,
  messagesRange,
} from '../test/chat-fixtures';
import {
  ACK_TIMEOUT_MS,
  CHANNELS_REFETCH_COALESCE_MS,
  READ_THROTTLE_MS,
  TYPING_SEND_INTERVAL_MS,
  TYPING_TTL_MS,
  createChatRealtime,
} from './chat-realtime';
import { PROJECT_ID } from '../test/board-fixtures';
import { chatApi } from './chat-api';
import { channelsLoaded } from './chat-slice';
import { NO_ANSWER_MESSAGE, OFFLINE_MESSAGE } from './chat-send-errors';

const OTHER_CHANNEL = uuid(41);
const DRAFT = { body: 'Привет, команда', mentions: [], cardIds: [] };

function setup(messageCount = 3) {
  const world = createChatWorld({
    messages: { [CHANNEL_RELEASE]: messagesRange(CHANNEL_RELEASE, 1, messageCount) },
  });
  world.store.dispatch(
    channelsLoaded([
      makeChannel(CHANNEL_RELEASE, 'релиз-2-4', { lastSeq: messageCount }),
      makeChannel(OTHER_CHANNEL, 'общий', { lastSeq: 5, unread: 2 }),
    ]),
  );
  let counter = 0;
  const realtime = createChatRealtime({
    client: world.client,
    dispatch: world.store.dispatch,
    getState: () => world.store.getState(),
    selfUserId: SELF_ID,
    createId: () => uuid(7000 + ++counter),
  });
  realtime.start();
  const chat = () => world.store.getState().chat;
  const sent = () => world.socket.ackedOf('chat.send');
  const sentIds = () =>
    sent().map((intent) => (intent.payload as { clientMessageId: string }).clientMessageId);
  const stored = (clientMessageId: string, seq: number, body = DRAFT.body): ChatMessage =>
    makeMessage(CHANNEL_RELEASE, seq, { authorId: SELF_ID, clientMessageId, body });
  const openReady = async () => {
    world.socket.serverConnects();
    realtime.openChannel(CHANNEL_RELEASE);
    await vi.waitFor(() => {
      expect(chat().timelines[CHANNEL_RELEASE]?.status).toBe('ready');
    });
  };
  const subscribeToChannelLists = async () => {
    const subscription = world.store.dispatch(
      chatApi.endpoints.listProjectChannels.initiate(PROJECT_ID),
    );
    await subscription.unwrap();
  };
  const channelListCalls = () => world.api.callsTo('GET', /\/projects\/[^/]+\/channels$/).length;
  const seqs = () => chat().timelines[CHANNEL_RELEASE]?.messages.map((message) => message.seq);
  return {
    ...world,
    realtime,
    chat,
    sent,
    sentIds,
    stored,
    openReady,
    seqs,
    subscribeToChannelLists,
    channelListCalls,
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('отправка сообщения', () => {
  it('держит сообщение в ожидании с clientMessageId и показывает сохранённое после ack', async () => {
    const world = setup();
    await world.openReady();

    world.realtime.send(CHANNEL_RELEASE, DRAFT);

    expect(world.chat().outbox).toMatchObject([
      { clientMessageId: uuid(7001), status: 'pending', body: DRAFT.body },
    ]);
    await vi.waitFor(() => {
      expect(world.sent()).toHaveLength(1);
    });
    expect(world.sent()[0]?.payload).toEqual({
      v: 1,
      channelId: CHANNEL_RELEASE,
      clientMessageId: uuid(7001),
      body: DRAFT.body,
      mentions: [],
      cardIds: [],
    });

    world.sent()[0]?.respond({ ok: true, data: world.stored(uuid(7001), 4) });

    await vi.waitFor(() => {
      expect(world.chat().outbox).toEqual([]);
    });
    expect(world.seqs()).toEqual([1, 2, 3, 4]);
  });

  it('отправляет и тогда, когда отправка пришла в тот же такт, что и завершение пустого прохода', async () => {
    const world = setup();
    world.socket.serverConnects();

    world.realtime.send(CHANNEL_RELEASE, DRAFT);

    await vi.waitFor(() => {
      expect(world.sent()).toHaveLength(1);
    });
  });

  it('отправляет по одному: второе уходит после подтверждения первого', async () => {
    const world = setup();
    await world.openReady();

    world.realtime.send(CHANNEL_RELEASE, { ...DRAFT, body: 'Первое' });
    world.realtime.send(CHANNEL_RELEASE, { ...DRAFT, body: 'Второе' });
    await vi.waitFor(() => {
      expect(world.sent()).toHaveLength(1);
    });
    expect(world.sentIds()).toEqual([uuid(7001)]);

    world.sent()[0]?.respond({ ok: true, data: world.stored(uuid(7001), 4, 'Первое') });

    await vi.waitFor(() => {
      expect(world.sentIds()).toEqual([uuid(7001), uuid(7002)]);
    });
  });

  it('помечает сообщение неотправленным, если сервер молчит дольше срока, и повторяет с тем же id', async () => {
    const world = setup();
    await world.openReady();
    world.realtime.send(CHANNEL_RELEASE, DRAFT);
    await vi.waitFor(() => {
      expect(world.sent()).toHaveLength(1);
    });

    await vi.advanceTimersByTimeAsync(ACK_TIMEOUT_MS);

    expect(world.chat().outbox).toMatchObject([
      { status: 'failed', errorMessage: NO_ANSWER_MESSAGE },
    ]);

    world.realtime.retry(uuid(7001));

    expect(world.chat().outbox).toMatchObject([{ status: 'pending', errorMessage: null }]);
    await vi.waitFor(() => {
      expect(world.sentIds()).toEqual([uuid(7001), uuid(7001)]);
    });
    world.sent()[1]?.respond({ ok: true, data: world.stored(uuid(7001), 4) });
    await vi.waitFor(() => {
      expect(world.chat().outbox).toEqual([]);
    });
    expect(world.seqs()).toEqual([1, 2, 3, 4]);
  });

  it('переводит отказ сервера в понятный текст и оставляет повтор', async () => {
    const world = setup();
    await world.openReady();
    world.realtime.send(CHANNEL_RELEASE, DRAFT);
    await vi.waitFor(() => {
      expect(world.sent()).toHaveLength(1);
    });

    world.sent()[0]?.respond({
      ok: false,
      error: { code: 'forbidden', message: 'forbidden: chat:write' },
    });

    await vi.waitFor(() => {
      expect(world.chat().outbox[0]?.status).toBe('failed');
    });
    expect(world.chat().outbox[0]?.errorMessage).toBe('Нет прав писать в этот канал.');
  });

  it('не принимает ack неизвестной формы за сохранённое сообщение', async () => {
    const world = setup();
    await world.openReady();
    world.realtime.send(CHANNEL_RELEASE, DRAFT);
    await vi.waitFor(() => {
      expect(world.sent()).toHaveLength(1);
    });

    world.sent()[0]?.respond({ ok: true, data: { id: 'x' } });

    await vi.waitFor(() => {
      expect(world.chat().outbox[0]?.status).toBe('failed');
    });
    expect(world.seqs()).toEqual([1, 2, 3]);
  });

  it('без соединения сразу помечает сообщение неотправленным и ничего не шлёт', async () => {
    const world = setup();
    await world.openReady();
    world.socket.serverDrops('transport close');

    world.realtime.send(CHANNEL_RELEASE, DRAFT);

    await vi.waitFor(() => {
      expect(world.chat().outbox[0]).toMatchObject({
        status: 'failed',
        errorMessage: OFFLINE_MESSAGE,
      });
    });
    expect(world.sent()).toEqual([]);
  });

  it('убирает из исходящих сообщение, пришедшее из комнаты раньше ack, и не дублирует его после ack', async () => {
    const world = setup();
    await world.openReady();
    world.realtime.send(CHANNEL_RELEASE, DRAFT);
    await vi.waitFor(() => {
      expect(world.sent()).toHaveLength(1);
    });
    const message = world.stored(uuid(7001), 4);

    world.serverEmits('chat.message', chatMessageEvent(message));
    expect(world.chat().outbox).toEqual([]);
    expect(world.seqs()).toEqual([1, 2, 3, 4]);

    world.sent()[0]?.respond({ ok: true, data: message });
    await vi.advanceTimersByTimeAsync(0);
    expect(world.seqs()).toEqual([1, 2, 3, 4]);
  });
});

describe('переподключение', () => {
  it('досылает неподтверждённые по порядку с теми же id, затем догружает пропущенное и перечитывает каналы', async () => {
    const world = setup();
    await world.subscribeToChannelLists();
    await world.openReady();
    expect(world.channelListCalls()).toBe(1);
    world.realtime.send(CHANNEL_RELEASE, { ...DRAFT, body: 'Первое' });
    world.realtime.send(CHANNEL_RELEASE, { ...DRAFT, body: 'Второе' });
    await vi.waitFor(() => {
      expect(world.sent()).toHaveLength(1);
    });
    world.socket.serverDrops('transport close');

    world.socket.serverConnects();

    await vi.waitFor(() => {
      expect(world.sentIds()).toEqual([uuid(7001), uuid(7001)]);
    });
    world.sent()[1]?.respond({ ok: true, data: world.stored(uuid(7001), 4, 'Первое') });
    await vi.waitFor(() => {
      expect(world.sentIds()).toEqual([uuid(7001), uuid(7001), uuid(7002)]);
    });
    expect(world.api.callsTo('GET', /\/messages$/)).toHaveLength(1);
    world.sent()[2]?.respond({ ok: true, data: world.stored(uuid(7002), 5, 'Второе') });

    await vi.waitFor(() => {
      const catchUps = world.api
        .callsTo('GET', /\/messages$/)
        .filter((call) => call.search.has('after'));
      expect(catchUps.map((call) => call.search.get('after'))).toEqual(['5']);
    });
    await vi.advanceTimersByTimeAsync(CHANNELS_REFETCH_COALESCE_MS);
    await vi.waitFor(() => {
      expect(world.channelListCalls()).toBe(2);
    });
    expect(world.socket.emittedOf('room.join')).toEqual([
      { v: 1, room: { kind: 'chat', id: CHANNEL_RELEASE } },
      { v: 1, room: { kind: 'chat', id: CHANNEL_RELEASE } },
    ]);
  });

  it('не шлёт повторно подтверждённое и не трогает неотправленное: его повторяет человек', async () => {
    const world = setup();
    await world.openReady();
    world.realtime.send(CHANNEL_RELEASE, DRAFT);
    await vi.waitFor(() => {
      expect(world.sent()).toHaveLength(1);
    });
    await vi.advanceTimersByTimeAsync(ACK_TIMEOUT_MS);
    expect(world.chat().outbox[0]?.status).toBe('failed');
    world.socket.serverDrops('transport close');

    world.socket.serverConnects();
    await vi.advanceTimersByTimeAsync(0);

    expect(world.sent()).toHaveLength(1);
    expect(world.chat().outbox[0]?.status).toBe('failed');
  });
});

describe('история и порядок', () => {
  it('закрывает пропуск по seq догрузкой after=<последний seq>', async () => {
    const world = setup(5);
    await world.openReady();
    const later = [...messagesRange(CHANNEL_RELEASE, 1, 7)];
    world.api.calls.splice(0);

    world.serverEmits('chat.message', chatMessageEvent(later[6] as ChatMessage));

    expect(world.seqs()).toEqual([1, 2, 3, 4, 5]);
    await vi.waitFor(() => {
      expect(
        world.api.callsTo('GET', /\/messages$/).map((call) => call.search.get('after')),
      ).toEqual(['5']);
    });
  });

  it('игнорирует повтор уже показанного сообщения', async () => {
    const world = setup();
    await world.openReady();

    world.serverEmits('chat.message', chatMessageEvent(makeMessage(CHANNEL_RELEASE, 3)));

    expect(world.seqs()).toEqual([1, 2, 3]);
  });

  it('подгружает историю вверх до первого сообщения и останавливается, когда больше нет', async () => {
    const world = setup(120);
    await world.openReady();
    expect(world.seqs()?.[0]).toBe(71);
    expect(world.chat().timelines[CHANNEL_RELEASE]?.hasMoreBefore).toBe(true);

    world.realtime.loadOlder(CHANNEL_RELEASE);
    await vi.waitFor(() => {
      expect(world.seqs()?.[0]).toBe(21);
    });
    world.realtime.loadOlder(CHANNEL_RELEASE);
    await vi.waitFor(() => {
      expect(world.seqs()?.[0]).toBe(1);
    });

    expect(
      world.api.callsTo('GET', /\/messages$/).map((call) => call.search.get('before')),
    ).toEqual([null, '71', '21']);
    expect(world.chat().timelines[CHANNEL_RELEASE]?.hasMoreBefore).toBe(false);
    world.realtime.loadOlder(CHANNEL_RELEASE);
    expect(world.api.callsTo('GET', /\/messages$/)).toHaveLength(3);
  });

  it('при повторном открытии уже загруженного канала только догружает новое', async () => {
    const world = setup();
    await world.openReady();
    world.realtime.closeChannel();
    world.api.calls.splice(0);

    world.realtime.openChannel(CHANNEL_RELEASE);

    await vi.waitFor(() => {
      expect(
        world.api.callsTo('GET', /\/messages$/).map((call) => call.search.get('after')),
      ).toEqual(['3']);
    });
  });

  it('помечает ленту сбойной, если история не загрузилась', async () => {
    const world = createChatWorld({ onHistory: () => new Response('{}', { status: 500 }) });
    world.store.dispatch(channelsLoaded([makeChannel(CHANNEL_RELEASE, 'релиз-2-4')]));
    const realtime = createChatRealtime({
      client: world.client,
      dispatch: world.store.dispatch,
      getState: () => world.store.getState(),
      selfUserId: SELF_ID,
    });
    realtime.start();

    realtime.openChannel(CHANNEL_RELEASE);

    await vi.waitFor(() => {
      expect(world.store.getState().chat.timelines[CHANNEL_RELEASE]?.status).toBe('failed');
    });
  });
});

describe('«печатает…»', () => {
  const typingNames = (world: ReturnType<typeof setup>) =>
    world.realtime.typing.getSnapshot().get(CHANNEL_RELEASE);

  it('показывает имя и гасит его через 5 секунд без новых событий', async () => {
    const world = setup();
    await world.openReady();

    world.serverEmits(
      'chat.typing',
      chatTypingEvent(CHANNEL_RELEASE, MEMBER_TIMUR, 'Тимур Хасанов'),
    );
    expect(typingNames(world)).toEqual(['Тимур Хасанов']);

    vi.advanceTimersByTime(TYPING_TTL_MS - 1);
    expect(typingNames(world)).toEqual(['Тимур Хасанов']);
    vi.advanceTimersByTime(1);
    expect(typingNames(world)).toBeUndefined();
  });

  it('продлевает показ новым событием и убирает его, когда человек отправил сообщение', async () => {
    const world = setup();
    await world.openReady();
    const typing = chatTypingEvent(CHANNEL_RELEASE, MEMBER_TIMUR, 'Тимур Хасанов');
    world.serverEmits('chat.typing', typing);
    vi.advanceTimersByTime(TYPING_TTL_MS - 1000);
    world.serverEmits('chat.typing', typing);
    vi.advanceTimersByTime(TYPING_TTL_MS - 1000);
    expect(typingNames(world)).toEqual(['Тимур Хасанов']);

    world.serverEmits(
      'chat.message',
      chatMessageEvent(makeMessage(CHANNEL_RELEASE, 4, { authorId: MEMBER_TIMUR })),
    );

    expect(typingNames(world)).toBeUndefined();
  });

  it('не показывает себя и очищает всё при обрыве соединения', async () => {
    const world = setup();
    await world.openReady();
    world.serverEmits('chat.typing', chatTypingEvent(CHANNEL_RELEASE, SELF_ID, 'Анна Соколова'));
    expect(typingNames(world)).toBeUndefined();
    world.serverEmits(
      'chat.typing',
      chatTypingEvent(CHANNEL_RELEASE, MEMBER_TIMUR, 'Тимур Хасанов'),
    );

    world.socket.serverDrops('transport close');

    expect(typingNames(world)).toBeUndefined();
  });

  it('сообщает о своём наборе не чаще заданного интервала', async () => {
    const world = setup();
    await world.openReady();

    world.realtime.notifyTyping(CHANNEL_RELEASE);
    world.realtime.notifyTyping(CHANNEL_RELEASE);
    vi.advanceTimersByTime(TYPING_SEND_INTERVAL_MS - 1);
    world.realtime.notifyTyping(CHANNEL_RELEASE);
    expect(world.socket.emittedOf('chat.typing')).toHaveLength(1);

    vi.advanceTimersByTime(1);
    world.realtime.notifyTyping(CHANNEL_RELEASE);

    expect(world.socket.emittedOf('chat.typing')).toEqual([
      { v: 1, channelId: CHANNEL_RELEASE },
      { v: 1, channelId: CHANNEL_RELEASE },
    ]);
  });
});

describe('непрочитанные', () => {
  it('растит бейдж неоткрытого канала по chat.activity, а открытого не трогает', async () => {
    const world = setup();
    await world.openReady();

    world.serverEmits('chat.activity', chatActivityEvent(OTHER_CHANNEL, 6, true));
    world.serverEmits('chat.activity', chatActivityEvent(CHANNEL_RELEASE, 4));

    expect(world.chat().channels[OTHER_CHANNEL]).toMatchObject({
      lastSeq: 6,
      unread: 3,
      mentionCount: 1,
    });
    expect(world.chat().channels[CHANNEL_RELEASE]).toMatchObject({ unread: 0, lastSeq: 3 });
  });

  it('перечитывает списки каналов, если сигнал пришёл про неизвестный канал, одним запросом на серию', async () => {
    const world = setup();
    await world.subscribeToChannelLists();
    await world.openReady();

    world.serverEmits('chat.activity', chatActivityEvent(uuid(99), 1));
    world.serverEmits('chat.activity', chatActivityEvent(uuid(99), 2));
    await vi.advanceTimersByTimeAsync(CHANNELS_REFETCH_COALESCE_MS);

    await vi.waitFor(() => {
      expect(world.channelListCalls()).toBe(2);
    });
  });

  it('отправляет позицию чтения не чаще раза в секунду, последнюю — в конце окна', async () => {
    const world = setup(10);
    world.store.dispatch(
      channelsLoaded([makeChannel(CHANNEL_RELEASE, 'релиз-2-4', { lastSeq: 10, unread: 5 })]),
    );
    await world.openReady();
    const reads = () =>
      world.api.callsTo('POST', /\/read$/).map((call) => (call.body as { seq: number }).seq);

    world.realtime.markRead(CHANNEL_RELEASE, 8);
    world.realtime.markRead(CHANNEL_RELEASE, 9);
    world.realtime.markRead(CHANNEL_RELEASE, 10);

    await vi.waitFor(() => {
      expect(reads()).toEqual([8]);
    });
    await vi.advanceTimersByTimeAsync(READ_THROTTLE_MS);
    await vi.waitFor(() => {
      expect(reads()).toEqual([8, 10]);
    });

    world.realtime.markRead(CHANNEL_RELEASE, 10);
    await vi.advanceTimersByTimeAsync(READ_THROTTLE_MS * 2);
    expect(reads()).toEqual([8, 10]);
  });

  it('обнуляет бейдж сразу, а позицию сервера принимает из ответа', async () => {
    const world = setup(10);
    world.store.dispatch(
      channelsLoaded([
        makeChannel(OTHER_CHANNEL, 'общий', { lastSeq: 5, unread: 2, mentionCount: 1 }),
      ]),
    );
    world.socket.serverConnects();
    world.realtime.openChannel(OTHER_CHANNEL);
    await vi.waitFor(() => {
      expect(world.chat().timelines[OTHER_CHANNEL]?.status).toBe('ready');
    });

    world.realtime.markRead(OTHER_CHANNEL, 5);

    expect(world.chat().channels[OTHER_CHANNEL]).toMatchObject({ unread: 0, mentionCount: 0 });
  });
});
