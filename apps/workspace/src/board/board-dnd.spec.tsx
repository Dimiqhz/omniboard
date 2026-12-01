import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { Pages } from '../app/pages';
import { ToastProvider } from '../shared/ui/toast-provider';
import { createAppStore } from '../store/store';
import { jsonResponse } from '../test/auth-fixtures';
import { stubBoardLayout } from '../test/board-layout';
import {
  BOARD_ID,
  COLUMN_BACKLOG,
  COLUMN_DOING,
  COLUMN_TODO,
  createBoardApi,
  DEFAULT_COLUMNS,
  makeBoardView,
  makeCard,
  movedCard,
  writeCalls,
  type BoardApiOptions,
} from '../test/board-fixtures';

const backlog1 = makeCard(1, COLUMN_BACKLOG, { title: 'Экспорт отчёта в CSV' });
const backlog2 = makeCard(2, COLUMN_BACKLOG, { title: 'Журнал действий' });
const todo1 = makeCard(3, COLUMN_TODO, { title: 'Ротация токена' });
const todo2 = makeCard(4, COLUMN_TODO, { title: 'Индекс по исполнителю' });
const doing1 = makeCard(5, COLUMN_DOING, { title: 'Тёмная тема таблиц' });
const view = makeBoardView(DEFAULT_COLUMNS, [backlog1, backlog2, todo1, todo2, doing1]);

let restoreLayout: () => void;
beforeEach(() => {
  restoreLayout = stubBoardLayout();
});
afterEach(() => {
  restoreLayout();
  window.history.replaceState(null, '', '/');
});

async function renderBoard(options: BoardApiOptions) {
  window.history.replaceState(null, '', `/boards/${BOARD_ID}`);
  const api = createBoardApi(options);
  render(
    <Provider store={createAppStore(api.environment)}>
      <ToastProvider>
        <Pages />
      </ToastProvider>
    </Provider>,
  );
  await screen.findByRole('region', { name: 'Бэклог' });
  return api;
}

const cardButton = (key: string) =>
  screen.getByRole('button', { name: new RegExp(`^Карточка ${key}:`) });

function announcement(): string {
  return document.querySelector('[aria-live]')?.textContent ?? '';
}

function watchAnnouncements() {
  const heard: string[] = [];
  const observer = new MutationObserver((records) => {
    for (const record of records) {
      if (record.oldValue !== null && record.oldValue !== '') heard.push(record.oldValue);
      record.removedNodes.forEach((node) => {
        if (node.textContent !== null && node.textContent !== '') heard.push(node.textContent);
      });
    }
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    characterDataOldValue: true,
  });
  return {
    heard: () => [...heard, announcement()],
    stop: () => {
      observer.disconnect();
    },
  };
}

async function nextTick() {
  await act(async () => {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0);
    });
  });
}

const SPACE = { key: ' ', code: 'Space' };

async function pickUp(key: string) {
  const button = cardButton(key);
  button.focus();
  fireEvent.keyDown(button, SPACE);
  await nextTick();
}

describe('перетаскивание с клавиатуры: доступность', () => {
  it('карточка описана для диктора по-русски: роль и подсказка', async () => {
    await renderBoard({ view });

    const button = cardButton('OMNI-1');
    expect(button).toHaveAttribute('aria-roledescription', 'перемещаемая карточка');
    const hint = document.getElementById(button.getAttribute('aria-describedby') ?? '');
    expect(hint).toHaveTextContent('Чтобы взять карточку, нажмите пробел.');
    expect(hint).toHaveTextContent('Escape отменяет перемещение.');
  });

  it('пробел берёт карточку, диктор объявляет её и место', async () => {
    await renderBoard({ view });
    const announcements = watchAnnouncements();

    await pickUp('OMNI-1');

    await waitFor(() => {
      expect(announcements.heard()).toContain(
        'Карточка OMNI-1 «Экспорт отчёта в CSV» взята: колонка «Бэклог», место 1 из 2.',
      );
    });
    announcements.stop();
  });

  it('Escape отменяет перемещение и объявляет это; запросов нет', async () => {
    const api = await renderBoard({ view });
    await pickUp('OMNI-1');

    fireEvent.keyDown(document, { key: 'Escape', code: 'Escape' });

    await waitFor(() => {
      expect(announcement()).toBe('Перемещение отменено, карточка OMNI-1 осталась на месте.');
    });
    expect(writeCalls(api.calls)).toEqual([]);
  });

  it('в заполненную колонку с клавиатуры не уходит запрос: диктор объявляет место, уведомление объясняет отказ', async () => {
    const api = await renderBoard({
      view,
      onMove: () => jsonResponse(200, movedCard(doing1, COLUMN_TODO, 'zzz')),
    });
    await pickUp('OMNI-5');

    fireEvent.keyDown(document, { key: 'ArrowLeft', code: 'ArrowLeft' });
    await waitFor(() => {
      expect(announcement()).toMatch(/^Карточка OMNI-5 над местом: колонка «К работе»/);
    });
    fireEvent.keyDown(document, SPACE);

    await waitFor(() => {
      expect(announcement()).toMatch(/^Карточка OMNI-5 отпущена: колонка «К работе»/);
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('лимит 2');
    expect(writeCalls(api.calls)).toEqual([]);
  });

  it('в колонку с местом после отпускания уходит запрос с версией карточки', async () => {
    const api = await renderBoard({
      view,
      onMove: () => jsonResponse(200, movedCard(todo1, COLUMN_BACKLOG, 'zzz')),
    });
    await pickUp('OMNI-3');

    fireEvent.keyDown(document, { key: 'ArrowLeft', code: 'ArrowLeft' });
    await waitFor(() => {
      expect(announcement()).toMatch(/над местом: колонка «Бэклог»/);
    });
    fireEvent.keyDown(document, SPACE);

    await waitFor(() => {
      expect(writeCalls(api.calls)).toHaveLength(1);
    });
    expect(writeCalls(api.calls)[0]).toMatchObject({
      method: 'POST',
      path: `/boards/${BOARD_ID}/cards/${todo1.id}/move`,
      body: { toColumnId: COLUMN_BACKLOG, expectedVersion: 1 },
    });
  });

  it('при отказе сервера карточка возвращается, причина показана', async () => {
    await renderBoard({ view, onMove: () => jsonResponse(403, {}) });
    await pickUp('OMNI-3');
    fireEvent.keyDown(document, { key: 'ArrowLeft', code: 'ArrowLeft' });
    await waitFor(() => {
      expect(announcement()).toMatch(/над местом: колонка «Бэклог»/);
    });
    fireEvent.keyDown(document, SPACE);

    expect(await screen.findByRole('alert')).toHaveTextContent('нет прав на изменение этой доски');
    await waitFor(() => {
      expect(screen.getByRole('region', { name: 'К работе' })).toHaveTextContent('Ротация токена');
    });
  });
});
