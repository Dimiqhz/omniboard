import { screen } from '@testing-library/react';
import { createChatWorld, renderChatPage } from '../test/chat-harness';
import { stubChatLayout } from '../test/chat-layout';
import {
  CHANNEL_RELEASE,
  chatMessageEvent,
  makeChannel,
  makeMessage,
  messagesRange,
} from '../test/chat-fixtures';
import { makeBoardView, DEFAULT_COLUMNS } from '../test/board-fixtures';

const avatarRenders = vi.hoisted(() => ({ count: 0 }));

vi.mock('../shared/ui/avatar', async (importOriginal) => {
  const original = await importOriginal<typeof import('../shared/ui/avatar')>();
  return {
    ...original,
    Avatar: (props: Parameters<typeof original.Avatar>[0]) => {
      avatarRenders.count += 1;
      return original.Avatar(props);
    },
  };
});

const LOADED_MESSAGES = 1000;
const TEST_TIMEOUT_MS = 30_000;

let restoreLayout: () => void;
beforeEach(() => {
  restoreLayout = stubChatLayout();
  window.history.replaceState(null, '', '/chat');
});
afterEach(() => {
  restoreLayout();
});

describe('лента чата с загруженной историей', () => {
  it(
    'при приходе одного сообщения перерисовывает только новое сообщение',
    async () => {
      const world = createChatWorld({
        projectChannels: [makeChannel(CHANNEL_RELEASE, 'релиз-2-4', { lastSeq: LOADED_MESSAGES })],
        messages: { [CHANNEL_RELEASE]: messagesRange(CHANNEL_RELEASE, 1, LOADED_MESSAGES) },
        view: makeBoardView(DEFAULT_COLUMNS, []),
      });
      renderChatPage(world, CHANNEL_RELEASE);
      await screen.findByText(`Сообщение ${String(LOADED_MESSAGES)}`);
      world.serverConnects();
      avatarRenders.count = 0;

      world.serverEmits(
        'chat.message',
        chatMessageEvent(makeMessage(CHANNEL_RELEASE, LOADED_MESSAGES + 1)),
      );

      await screen.findByText(`Сообщение ${String(LOADED_MESSAGES + 1)}`);
      expect(avatarRenders.count).toBe(1);
    },
    TEST_TIMEOUT_MS,
  );
});
