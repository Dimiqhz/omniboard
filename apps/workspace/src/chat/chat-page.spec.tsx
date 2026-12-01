import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { RealtimeContext } from '../realtime/realtime-context';
import { ToastProvider } from '../shared/ui/toast-provider';
import {
  BOARD_ID,
  COLUMN_BACKLOG,
  DEFAULT_COLUMNS,
  MEMBER_MAXIM,
  makeBoardView,
  makeCard,
  uuid,
} from '../test/board-fixtures';
import { createChatWorld, renderChatPage, type ChatWorld } from '../test/chat-harness';
import { stubChatLayout, MESSAGE_HEIGHT } from '../test/chat-layout';
import {
  CHANNEL_DIRECT,
  CHANNEL_GENERAL,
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
import { TYPING_TTL_MS } from './chat-realtime';
import { ChatPage } from './chat-page';

const CARD = makeCard(1, COLUMN_BACKLOG, { title: 'Экспорт отчёта в CSV' });
const VIEW = makeBoardView(DEFAULT_COLUMNS, [CARD]);

const RELEASE = makeChannel(CHANNEL_RELEASE, 'релиз-2-4', {
  lastSeq: 8,
  unread: 3,
  mentionCount: 1,
});
const GENERAL = makeChannel(CHANNEL_GENERAL, 'общий', { lastSeq: 2, unread: 2 });
const DIRECT = makeChannel(CHANNEL_DIRECT, 'Максим Одинцов', {
  kind: 'direct',
  projectId: null,
  peerUserId: MEMBER_MAXIM,
  lastSeq: 4,
  unread: 1,
});

let restoreLayout: () => void;
beforeEach(() => {
  restoreLayout = stubChatLayout();
  window.history.replaceState(null, '', '/chat');
});
afterEach(() => {
  vi.useRealTimers();
  restoreLayout();
});

function worldWith(overrides: Parameters<typeof createChatWorld>[0] = {}) {
  return createChatWorld({
    projectChannels: [RELEASE, GENERAL],
    directChannels: [DIRECT],
    messages: {
      [CHANNEL_RELEASE]: messagesRange(CHANNEL_RELEASE, 1, 8),
      [CHANNEL_DIRECT]: messagesRange(CHANNEL_DIRECT, 1, 4),
    },
    view: VIEW,
    ...overrides,
  });
}

async function openChannel(world: ChatWorld, channelId: string | null = CHANNEL_RELEASE) {
  const rendered = renderChatPage(world, channelId);
  await screen.findByRole('link', { name: /релиз-2-4/ });
  if (channelId !== null) await screen.findByRole('log');
  return rendered;
}

const logOf = () => screen.getByRole('log');
const listElement = () => logOf();

describe('список каналов', () => {
  it('показывает каналы проекта и личные с бейджами непрочитанных и упоминаний', async () => {
    await openChannel(worldWith(), null);

    const release = screen.getByRole('link', { name: /релиз-2-4/ });
    expect(release).toHaveAttribute('href', `/chat/${CHANNEL_RELEASE}`);
    expect(release).toHaveTextContent('Непрочитанных: 3, упоминаний: 1');
    expect(screen.getByRole('link', { name: /общий/ })).toHaveTextContent('Непрочитанных: 2');
    expect(screen.getByRole('link', { name: /Максим Одинцов/ })).toHaveTextContent(
      'Непрочитанных: 1',
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Чат' })).toBeInTheDocument();
  });

  it('открытый канал отмечен и без бейджа, а заголовок называет канал', async () => {
    await openChannel(worldWith());

    const release = screen.getByRole('link', { name: /релиз-2-4/ });
    expect(release).toHaveAttribute('aria-current', 'page');
    expect(release).not.toHaveTextContent('Непрочитанных');
    expect(screen.getByRole('heading', { level: 1, name: 'Чат: #релиз-2-4' })).toBeInTheDocument();
  });

  it('растит бейдж другого канала по chat.activity', async () => {
    const world = worldWith();
    await openChannel(world);
    world.serverConnects();

    world.serverEmits('chat.activity', chatActivityEvent(CHANNEL_GENERAL, 3, true));

    expect(screen.getByRole('link', { name: /общий/ })).toHaveTextContent(
      'Непрочитанных: 3, упоминаний: 1',
    );
  });

  it('говорит, что канал не найден, если его нет в списках', async () => {
    const world = worldWith();
    renderChatPage(world, uuid(99));

    expect(await screen.findByText(/Канал не найден/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Чат' })).toBeInTheDocument();
  });

  it('показывает ошибку списка с повтором', async () => {
    const world = worldWith();
    world.api.fetchFn.mockImplementationOnce(() =>
      Promise.resolve(new Response('{}', { status: 500 })),
    );
    renderChatPage(world, null);

    const alert = await screen.findAllByRole('alert');
    expect(alert.length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: 'Повторить' }).length).toBeGreaterThan(0);
  });

  it('открывает личный канал с коллегой и переходит в него', async () => {
    const world = worldWith({
      onOpenDirect: (userId) =>
        new Response(
          JSON.stringify(
            makeChannel(uuid(60), 'Тимур Хасанов', {
              kind: 'direct',
              projectId: null,
              peerUserId: userId,
            }),
          ),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });
    await openChannel(world, null);
    await screen.findByRole('button', { name: 'Написать коллеге' });

    fireEvent.click(screen.getByRole('button', { name: 'Написать коллеге' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Тимур Хасанов' }));

    await waitFor(() => {
      expect(window.location.pathname).toBe(`/chat/${uuid(60)}`);
    });
    expect(world.api.callsTo('POST', /\/channels\/direct$/)[0]?.body).toEqual({
      userId: MEMBER_TIMUR,
    });
  });
});

describe('лента', () => {
  it('грузит последнюю страницу и ставит разделитель «Новые сообщения» перед первым непрочитанным', async () => {
    await openChannel(worldWith());

    const items = within(logOf()).getAllByRole('listitem');
    const texts = items.map((item) => item.textContent);
    const dividerIndex = texts.findIndex((text) => text === 'Новые сообщения');
    expect(dividerIndex).toBe(5);
    expect(texts[dividerIndex + 1]).toContain('Сообщение 6');
    expect(texts[dividerIndex - 1]).toContain('Сообщение 5');
    expect(listElement().scrollTop).toBe(8 * MESSAGE_HEIGHT);
  });

  it('подгружает историю вверх и сохраняет позицию прокрутки', async () => {
    const world = worldWith({
      messages: { [CHANNEL_RELEASE]: messagesRange(CHANNEL_RELEASE, 1, 120) },
    });
    await openChannel(world);
    await screen.findByText('Сообщение 120');
    expect(screen.queryByText('Сообщение 70')).not.toBeInTheDocument();
    expect(listElement().scrollTop).toBe(50 * MESSAGE_HEIGHT);

    listElement().scrollTop = 0;
    fireEvent.scroll(listElement());

    await screen.findByText('Сообщение 70');
    expect(
      world.api.callsTo('GET', /\/messages$/).map((call) => call.search.get('before')),
    ).toEqual([null, '71']);
    expect(listElement().scrollTop).toBe(50 * MESSAGE_HEIGHT);
  });

  it('подгружает историю и по кнопке; когда истории больше нет, кнопки нет', async () => {
    const world = worldWith({
      messages: { [CHANNEL_RELEASE]: messagesRange(CHANNEL_RELEASE, 1, 60) },
    });
    await openChannel(world);

    fireEvent.click(await screen.findByRole('button', { name: 'Показать более ранние' }));

    await screen.findByText('Сообщение 1');
    expect(screen.queryByRole('button', { name: 'Показать более ранние' })).not.toBeInTheDocument();
  });

  it('не прокручивает ленту вниз за новым сообщением, пока читатель ушёл вверх', async () => {
    const world = worldWith();
    await openChannel(world);
    world.serverConnects();
    listElement().scrollTop = 0;
    fireEvent.scroll(listElement());

    world.serverEmits('chat.message', chatMessageEvent(makeMessage(CHANNEL_RELEASE, 9)));

    await screen.findByText('Сообщение 9');
    expect(listElement().scrollTop).toBe(0);
  });

  it('прокручивает вниз за новым сообщением, пока читатель внизу', async () => {
    const world = worldWith();
    await openChannel(world);
    world.serverConnects();

    world.serverEmits('chat.message', chatMessageEvent(makeMessage(CHANNEL_RELEASE, 9)));

    await screen.findByText('Сообщение 9');
    expect(listElement().scrollTop).toBe(9 * MESSAGE_HEIGHT);
  });

  it('отмечает канал прочитанным, когда последнее сообщение на виду', async () => {
    const world = worldWith();
    await openChannel(world);

    await waitFor(() => {
      expect(world.api.callsTo('POST', /\/read$/).map((call) => call.body)).toEqual([{ seq: 8 }]);
    });
  });

  it('не отмечает прочитанным новое сообщение, пока лента прокручена вверх', async () => {
    const world = worldWith({
      messages: { [CHANNEL_RELEASE]: messagesRange(CHANNEL_RELEASE, 1, 120) },
    });
    await openChannel(world);
    world.serverConnects();
    await screen.findByText('Сообщение 120');
    await waitFor(() => {
      expect(world.api.callsTo('POST', /\/read$/)).toHaveLength(1);
    });
    listElement().scrollTop = 0;
    fireEvent.scroll(listElement());
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    world.serverEmits('chat.message', chatMessageEvent(makeMessage(CHANNEL_RELEASE, 121)));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });

    expect(screen.getByText('Сообщение 121')).toBeInTheDocument();
    expect(world.api.callsTo('POST', /\/read$/)).toHaveLength(1);
  });

  it('показывает сообщение с упоминанием вас пометкой «Вам»', async () => {
    const world = worldWith({
      messages: {
        [CHANNEL_RELEASE]: [
          makeMessage(CHANNEL_RELEASE, 1, { body: '@Анна Соколова, глянь', mentions: [SELF_ID] }),
        ],
      },
    });
    await openChannel(world);

    expect(await screen.findByText('Вам')).toBeInTheDocument();
  });

  it('ведёт ссылку на карточку в сообщении на её доску', async () => {
    const world = worldWith({
      messages: {
        [CHANNEL_RELEASE]: [
          makeMessage(CHANNEL_RELEASE, 1, { body: 'Глянь OMNI-1', cardIds: [CARD.id] }),
        ],
      },
    });
    await openChannel(world);

    const link = await screen.findByRole('link', { name: 'OMNI-1' });
    expect(link).toHaveAttribute('href', `/boards/${BOARD_ID}/cards/${CARD.id}`);
  });

  it('называет автора вне списка участников нейтрально', async () => {
    const world = worldWith({
      messages: { [CHANNEL_RELEASE]: [makeMessage(CHANNEL_RELEASE, 1, { authorId: uuid(77) })] },
    });
    await openChannel(world);

    expect(await screen.findByText('Участник')).toBeInTheDocument();
  });

  it('показывает ошибку загрузки ленты и перечитывает её по кнопке', async () => {
    let attempts = 0;
    const world = worldWith({
      onHistory: () => {
        attempts += 1;
        return attempts === 1 ? new Response('{}', { status: 500 }) : undefined;
      },
    });
    renderChatPage(world, CHANNEL_RELEASE);
    const alert = await screen.findByText(/Не удалось загрузить сообщения/);

    fireEvent.click(
      within(alert.closest('[role="alert"]') as HTMLElement).getByRole('button', {
        name: 'Повторить',
      }),
    );

    expect(await screen.findByText('Сообщение 8')).toBeInTheDocument();
  });
});

describe('«печатает…»', () => {
  it('показывает имя и убирает его через 5 секунд без событий', async () => {
    const world = worldWith();
    await openChannel(world);
    world.serverConnects();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    world.serverEmits(
      'chat.typing',
      chatTypingEvent(CHANNEL_RELEASE, MEMBER_TIMUR, 'Тимур Хасанов'),
    );
    expect(screen.getByText('Тимур Хасанов печатает…')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(TYPING_TTL_MS);
    });
    expect(screen.queryByText(/печатает/)).not.toBeInTheDocument();
  });

  it('называет двоих и сворачивает троих и больше', async () => {
    const world = worldWith();
    await openChannel(world);
    world.serverConnects();

    world.serverEmits(
      'chat.typing',
      chatTypingEvent(CHANNEL_RELEASE, MEMBER_TIMUR, 'Тимур Хасанов'),
    );
    world.serverEmits(
      'chat.typing',
      chatTypingEvent(CHANNEL_RELEASE, MEMBER_MAXIM, 'Максим Одинцов'),
    );
    expect(screen.getByText('Тимур Хасанов и Максим Одинцов печатают…')).toBeInTheDocument();

    world.serverEmits('chat.typing', chatTypingEvent(CHANNEL_RELEASE, uuid(88), 'Дарья Лаврова'));
    expect(screen.getByText('Несколько человек печатают…')).toBeInTheDocument();
  });

  it('сообщает серверу о своём наборе', async () => {
    const world = worldWith();
    await openChannel(world);
    world.serverConnects();

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'при' } });

    expect(world.socket.emittedOf('chat.typing')).toEqual([{ v: 1, channelId: CHANNEL_RELEASE }]);
  });
});

describe('ввод', () => {
  const type = (value: string) => {
    const input = screen.getByRole('combobox');
    fireEvent.change(input, { target: { value, selectionStart: value.length } });
    return input;
  };

  it('отправляет по Enter, показывает «Отправляется…» и убирает пометку после ack', async () => {
    const world = worldWith();
    await openChannel(world);
    world.serverConnects();

    const input = type('  Привет всем  ');
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(screen.getByText('Отправляется…')).toBeInTheDocument();
    expect(input).toHaveValue('');
    await waitFor(() => {
      expect(world.socket.ackedOf('chat.send')).toHaveLength(1);
    });
    const payload = world.socket.ackedOf('chat.send')[0]?.payload as {
      body: string;
      clientMessageId: string;
    };
    expect(payload.body).toBe('Привет всем');

    await act(async () => {
      world.socket.ackedOf('chat.send')[0]?.respond({
        ok: true,
        data: makeMessage(CHANNEL_RELEASE, 9, {
          authorId: SELF_ID,
          body: 'Привет всем',
          clientMessageId: payload.clientMessageId,
        }),
      });
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(screen.queryByText('Отправляется…')).not.toBeInTheDocument();
    });
    expect(screen.getAllByText('Привет всем')).toHaveLength(1);
  });

  it('не отправляет пустое и переносит строку по Shift+Enter', async () => {
    const world = worldWith();
    await openChannel(world);
    world.serverConnects();

    fireEvent.keyDown(type('   '), { key: 'Enter' });
    fireEvent.keyDown(type('текст'), { key: 'Enter', shiftKey: true });

    expect(world.socket.ackedOf('chat.send')).toHaveLength(0);
    expect(screen.queryByText('Отправляется…')).not.toBeInTheDocument();
  });

  it('показывает неотправленное с кнопкой «Повторить» и повторяет с тем же clientMessageId', async () => {
    const world = worldWith();
    await openChannel(world);
    world.serverConnects();
    world.socket.serverDrops('transport close');

    fireEvent.keyDown(type('Не дойдёт'), { key: 'Enter' });

    const failed = await screen.findByText(/Не отправлено/);
    expect(failed).toHaveTextContent('Нет соединения с сервером.');
    world.serverConnects();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    await waitFor(() => {
      expect(world.socket.ackedOf('chat.send')).toHaveLength(1);
    });
    expect(screen.getByText('Отправляется…')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Повторить' })).not.toBeInTheDocument();
  });

  it('предлагает участников по «@», вставляет имя и отправляет id упомянутого', async () => {
    const world = worldWith();
    await openChannel(world);
    world.serverConnects();
    await screen.findByRole('combobox');
    await waitFor(() => {
      expect(world.api.callsTo('GET', /\/members$/)).toHaveLength(1);
    });
    await act(async () => {
      await Promise.resolve();
    });

    const input = type('Глянь, @ма');
    const options = await screen.findAllByRole('option');
    expect(options.map((option) => option.textContent)).toEqual(['Максим Одинцов']);
    expect(input).toHaveAttribute('aria-expanded', 'true');

    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input).toHaveValue('Глянь, @Максим Одинцов ');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    fireEvent.keyDown(type('Глянь, @Максим Одинцов до обеда'), { key: 'Enter' });

    await waitFor(() => {
      expect(world.socket.ackedOf('chat.send')).toHaveLength(1);
    });
    expect(world.socket.ackedOf('chat.send')[0]?.payload).toMatchObject({
      body: 'Глянь, @Максим Одинцов до обеда',
      mentions: [MEMBER_MAXIM],
    });
  });

  it('не упоминает того, чьё имя стёрли из текста, и не предлагает себя', async () => {
    const world = worldWith();
    await openChannel(world);
    world.serverConnects();
    await waitFor(() => {
      expect(world.api.callsTo('GET', /\/members$/)).toHaveLength(1);
    });
    await act(async () => {
      await Promise.resolve();
    });

    const input = type('@Ан');
    expect(screen.queryByRole('option', { name: 'Анна Соколова' })).not.toBeInTheDocument();

    type('@Тим');
    const option = await screen.findByRole('option', { name: 'Тимур Хасанов' });
    fireEvent.mouseDown(option);
    type('просто текст');
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => {
      expect(world.socket.ackedOf('chat.send')).toHaveLength(1);
    });
    expect(world.socket.ackedOf('chat.send')[0]?.payload).toMatchObject({ mentions: [] });
  });

  it('Escape закрывает список участников без вставки', async () => {
    const world = worldWith();
    await openChannel(world);
    await waitFor(() => {
      expect(world.api.callsTo('GET', /\/members$/)).toHaveLength(1);
    });
    await act(async () => {
      await Promise.resolve();
    });

    const input = type('@Ти');
    await screen.findByRole('listbox');
    fireEvent.keyDown(input, { key: 'Escape' });

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input).toHaveValue('@Ти');
  });

  it('вставляет ссылку на карточку и отправляет её id', async () => {
    const world = worldWith();
    await openChannel(world);
    world.serverConnects();

    fireEvent.click(screen.getByRole('button', { name: 'Карточка' }));
    const picker = await screen.findByRole('group', { name: 'Ссылка на карточку' });
    fireEvent.change(within(picker).getByRole('textbox'), { target: { value: 'csv' } });
    fireEvent.click(await within(picker).findByRole('button', { name: /OMNI-1/ }));

    const input = screen.getByRole('combobox');
    expect(input).toHaveValue('OMNI-1 ');
    expect(screen.queryByRole('group', { name: 'Ссылка на карточку' })).not.toBeInTheDocument();

    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => {
      expect(world.socket.ackedOf('chat.send')).toHaveLength(1);
    });
    expect(world.socket.ackedOf('chat.send')[0]?.payload).toMatchObject({
      body: 'OMNI-1',
      cardIds: [CARD.id],
    });
  });

  it('в личном канале не предлагает упоминания', async () => {
    const world = worldWith();
    await openChannel(world, CHANNEL_DIRECT);

    fireEvent.change(screen.getByRole('combobox'), {
      target: { value: '@ти', selectionStart: 3 },
    });

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});

describe('вне соединения', () => {
  it('история грузится по REST, а отправка сразу получает отказ', async () => {
    const world = worldWith();
    render(
      <Provider store={world.store}>
        <RealtimeContext.Provider value={null}>
          <ToastProvider>
            <ChatPage channelId={CHANNEL_RELEASE} />
          </ToastProvider>
        </RealtimeContext.Provider>
      </Provider>,
    );

    await screen.findByText('Сообщение 8');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Привет' } });
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Enter' });

    expect(await screen.findByText(/Не отправлено/)).toHaveTextContent(
      'Нет соединения с сервером.',
    );
  });
});
