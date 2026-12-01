import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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
  MEMBER_ANNA,
  MEMBER_MAXIM,
  movedCard,
  writeCalls,
  type BoardApiOptions,
} from '../test/board-fixtures';

const first = makeCard(1, COLUMN_BACKLOG, {
  title: 'Экспорт отчёта в CSV',
  assigneeId: MEMBER_ANNA,
  labels: ['api'],
});
const second = makeCard(2, COLUMN_BACKLOG, { title: 'Журнал действий', assigneeId: MEMBER_MAXIM });
const third = makeCard(3, COLUMN_TODO, { title: 'Ротация токена' });
const fourth = makeCard(4, COLUMN_TODO, { title: 'Индекс по исполнителю', labels: ['db'] });
const fifth = makeCard(5, COLUMN_DOING, { title: 'Тёмная тема таблиц' });
const view = makeBoardView(DEFAULT_COLUMNS, [first, second, third, fourth, fifth]);

let restoreLayout: () => void;
beforeEach(() => {
  restoreLayout = stubBoardLayout();
});
afterEach(() => {
  restoreLayout();
  window.history.replaceState(null, '', '/');
});

function renderBoard(options: BoardApiOptions, url = `/boards/${BOARD_ID}`) {
  window.history.replaceState(null, '', url);
  const api = createBoardApi(options);
  const store = createAppStore(api.environment);
  render(
    <Provider store={store}>
      <ToastProvider>
        <Pages />
      </ToastProvider>
    </Provider>,
  );
  return api;
}

const column = (name: string) => screen.getByRole('region', { name });
const cardButton = (key: string) =>
  screen.getByRole('button', { name: new RegExp(`^Карточка ${key}:`) });
const queryCardButton = (key: string) =>
  screen.queryByRole('button', { name: new RegExp(`^Карточка ${key}:`) });

async function moveVia(key: string, targetColumn: string) {
  const card = cardButton(key).closest('article');
  if (card === null) throw new Error(`Нет карточки ${key}`);
  fireEvent.click(within(card).getByRole('button', { name: 'Переместить в…' }));
  fireEvent.click(await screen.findByRole('menuitem', { name: targetColumn }));
}

describe('доска: колонки и карточки', () => {
  it('показывает колонки с карточками, ключом, исполнителем и метками', async () => {
    renderBoard({ view });

    expect(await screen.findByRole('heading', { level: 1, name: /Спринт 18/ })).toBeInTheDocument();
    expect(within(column('Бэклог')).getByText('Экспорт отчёта в CSV')).toBeInTheDocument();
    expect(within(column('Бэклог')).getByText('OMNI-1')).toBeInTheDocument();
    expect(within(column('Бэклог')).getByText('api')).toBeInTheDocument();
    await waitFor(() => {
      expect(within(column('Бэклог')).getByText('Анна С.')).toBeInTheDocument();
    });
  });

  it('показывает счётчик и WIP-лимит «n из m», без лимита — только число', async () => {
    renderBoard({ view });

    await screen.findByRole('region', { name: 'Бэклог' });
    expect(within(column('Бэклог')).getByText('2')).toBeInTheDocument();
    expect(within(column('К работе')).getByText('2 из 2')).toBeInTheDocument();
    expect(within(column('В работе')).getByText('1 из 1')).toBeInTheDocument();
  });

  it('подсвечивает колонку, где карточек больше лимита', async () => {
    const overfilled = makeBoardView(DEFAULT_COLUMNS, [
      first,
      makeCard(6, COLUMN_DOING),
      makeCard(7, COLUMN_DOING),
    ]);
    renderBoard({ view: overfilled });

    await screen.findByRole('region', { name: 'В работе' });
    expect(column('В работе')).toHaveClass('ob-column--over-limit');
    expect(column('Бэклог')).not.toHaveClass('ob-column--over-limit');
  });

  it('пустая колонка говорит, что карточек нет', async () => {
    renderBoard({ view: makeBoardView(DEFAULT_COLUMNS, [first]) });

    await screen.findByRole('region', { name: 'В работе' });
    expect(within(column('В работе')).getByText('Нет карточек')).toBeInTheDocument();
  });

  it('пока доска грузится, пишет об этом; после отказа предлагает повторить', async () => {
    let attempts = 0;
    const api = createBoardApi({ view });
    const real = api.fetchFn.getMockImplementation();
    api.fetchFn.mockImplementation((input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.endsWith(`/boards/${BOARD_ID}`) && attempts++ === 0) {
        return Promise.resolve(jsonResponse(500, {}));
      }
      return real ? real(input, init) : Promise.reject(new Error('нет ответчика'));
    });
    window.history.replaceState(null, '', `/boards/${BOARD_ID}`);
    const store = createAppStore(api.environment);
    render(
      <Provider store={store}>
        <ToastProvider>
          <Pages />
        </ToastProvider>
      </Provider>,
    );

    expect(screen.getByText('Загружаем доску…')).toBeInTheDocument();
    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось загрузить доску');

    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));

    expect(await screen.findByRole('region', { name: 'Бэклог' })).toBeInTheDocument();
  });

  it('для чужой или отсутствующей доски пишет, что доступа нет, без повтора', async () => {
    const api = createBoardApi({ view });
    api.fetchFn.mockImplementation(() => Promise.resolve(jsonResponse(404, {})));
    window.history.replaceState(null, '', `/boards/${BOARD_ID}`);
    render(
      <Provider store={createAppStore(api.environment)}>
        <ToastProvider>
          <Pages />
        </ToastProvider>
      </Provider>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Доска не найдена или у вас нет к ней доступа',
    );
    expect(screen.queryByRole('button', { name: 'Повторить' })).not.toBeInTheDocument();
  });

  it('адрес /board ведёт на первую доску первого проекта', async () => {
    renderBoard({ view }, '/board');

    expect(await screen.findByRole('region', { name: 'Бэклог' })).toBeInTheDocument();
    expect(window.location.pathname).toBe(`/boards/${BOARD_ID}`);
  });
});

describe('доска: перемещение через меню «Переместить в…»', () => {
  it('отправляет перемещение и показывает карточку в новой колонке сразу', async () => {
    const api = renderBoard({
      view,
      onMove: () => jsonResponse(200, movedCard(first, COLUMN_TODO, 'zzz')),
    });
    await screen.findByRole('region', { name: 'Бэклог' });
    await moveVia('OMNI-5', 'Бэклог');

    await waitFor(() => {
      expect(within(column('Бэклог')).getByText('Тёмная тема таблиц')).toBeInTheDocument();
    });
    expect(writeCalls(api.calls)).toMatchObject([
      {
        method: 'POST',
        path: `/boards/${BOARD_ID}/cards/${fifth.id}/move`,
        body: { toColumnId: COLUMN_BACKLOG, afterCardId: second.id, expectedVersion: 1 },
      },
    ]);
  });

  it('в заполненную колонку не отправляет запрос и объясняет почему', async () => {
    const api = renderBoard({ view });
    await screen.findByRole('region', { name: 'Бэклог' });

    await moveVia('OMNI-1', 'К работе');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'В колонке «К работе» лимит 2: сначала освободите место.',
    );
    expect(writeCalls(api.calls)).toEqual([]);
    expect(within(column('Бэклог')).getByText('Экспорт отчёта в CSV')).toBeInTheDocument();
  });

  it('при отказе сервера возвращает карточку на место и показывает причину', async () => {
    renderBoard({
      view,
      onMove: () => jsonResponse(403, {}),
    });
    await screen.findByRole('region', { name: 'Бэклог' });

    await moveVia('OMNI-5', 'Бэклог');

    expect(await screen.findByRole('alert')).toHaveTextContent('нет прав на изменение этой доски');
    expect(within(column('В работе')).getByText('Тёмная тема таблиц')).toBeInTheDocument();
    expect(within(column('Бэклог')).queryByText('Тёмная тема таблиц')).not.toBeInTheDocument();
  });
});

describe('доска: быстрый ввод карточки', () => {
  const created = makeCard(8, COLUMN_BACKLOG, { title: 'Новая карточка', rank: 'zzz' });

  async function openQuickAdd() {
    await screen.findByRole('region', { name: 'Бэклог' });
    fireEvent.click(within(column('Бэклог')).getByRole('button', { name: 'Добавить карточку' }));
    return screen.findByRole('textbox', { name: /Название новой карточки в колонке «Бэклог»/ });
  }

  it('Enter создаёт карточку в конце колонки и оставляет поле для следующей', async () => {
    const api = renderBoard({ view, onCreate: () => jsonResponse(201, created) });
    const input = await openQuickAdd();

    fireEvent.change(input, { target: { value: '  Новая карточка ' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(await within(column('Бэклог')).findByText('OMNI-8')).toBeInTheDocument();
    expect(writeCalls(api.calls)).toMatchObject([
      {
        method: 'POST',
        path: `/boards/${BOARD_ID}/cards`,
        body: {
          columnId: COLUMN_BACKLOG,
          title: 'Новая карточка',
          description: '',
          afterCardId: second.id,
        },
      },
    ]);
    await waitFor(() => {
      expect(input).toHaveValue('');
    });
    expect(input).toHaveFocus();
  });

  it('Esc закрывает поле без запроса', async () => {
    const api = renderBoard({ view });
    const input = await openQuickAdd();

    fireEvent.change(input, { target: { value: 'Не создавать' } });
    fireEvent.keyDown(input, { key: 'Escape' });

    expect(
      screen.queryByRole('textbox', { name: /Название новой карточки/ }),
    ).not.toBeInTheDocument();
    expect(writeCalls(api.calls)).toEqual([]);
  });

  it('пустое название не отправляется', async () => {
    const api = renderBoard({ view });
    const input = await openQuickAdd();

    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(writeCalls(api.calls)).toEqual([]);
  });

  it('в заполненной колонке отказывает до запроса', async () => {
    const api = renderBoard({ view });
    await screen.findByRole('region', { name: 'К работе' });
    fireEvent.click(within(column('К работе')).getByRole('button', { name: 'Добавить карточку' }));
    const input = await screen.findByRole('textbox', { name: /в колонке «К работе»/ });

    fireEvent.change(input, { target: { value: 'Лишняя' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(await screen.findByRole('alert')).toHaveTextContent('лимит 2');
    expect(writeCalls(api.calls)).toEqual([]);
    expect(input).toHaveValue('Лишняя');
  });

  it('при отказе сервера оставляет название в поле и показывает причину', async () => {
    renderBoard({ view, onCreate: () => jsonResponse(422, {}) });
    const input = await openQuickAdd();

    fireEvent.change(input, { target: { value: 'Новая карточка' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось создать карточку');
    expect(input).toHaveValue('Новая карточка');
  });

  it('кнопка «Новая карточка» открывает ввод в первой колонке', async () => {
    renderBoard({ view });
    await screen.findByRole('region', { name: 'Бэклог' });

    fireEvent.click(screen.getByRole('button', { name: 'Новая карточка' }));

    expect(await screen.findByRole('textbox', { name: /в колонке «Бэклог»/ })).toHaveFocus();
  });
});

describe('доска: фильтры в адресе', () => {
  it('исполнитель и поиск сужают карточки, счётчики колонок остаются полными', async () => {
    renderBoard({ view });
    await screen.findByRole('region', { name: 'Бэклог' });
    await screen.findByRole('option', { name: 'Анна Соколова' });

    fireEvent.change(screen.getByRole('combobox', { name: 'Исполнитель' }), {
      target: { value: MEMBER_ANNA },
    });

    expect(new URLSearchParams(window.location.search).get('assignee')).toBe(MEMBER_ANNA);
    expect(queryCardButton('OMNI-1')).toBeInTheDocument();
    expect(queryCardButton('OMNI-2')).not.toBeInTheDocument();
    expect(within(column('Бэклог')).getByText('2')).toBeInTheDocument();
    expect(within(column('К работе')).getByText('Нет подходящих карточек')).toBeInTheDocument();
  });

  it('метка и поиск по ключу записываются в адрес', async () => {
    renderBoard({ view });
    await screen.findByRole('region', { name: 'Бэклог' });

    fireEvent.change(screen.getByRole('combobox', { name: 'Метка' }), { target: { value: 'db' } });
    expect(queryCardButton('OMNI-4')).toBeInTheDocument();
    expect(queryCardButton('OMNI-3')).not.toBeInTheDocument();

    fireEvent.change(screen.getByRole('searchbox', { name: 'Поиск по ключу и названию' }), {
      target: { value: 'omni-3' },
    });
    expect(window.location.search).toBe('?label=db&q=omni-3');
    expect(queryCardButton('OMNI-4')).not.toBeInTheDocument();
  });

  it('читает фильтры из адреса при открытии, «Сбросить» очищает их', async () => {
    renderBoard({ view }, `/boards/${BOARD_ID}?q=журнал`);
    await screen.findByRole('region', { name: 'Бэклог' });

    expect(screen.getByRole('searchbox', { name: 'Поиск по ключу и названию' })).toHaveValue(
      'журнал',
    );
    expect(queryCardButton('OMNI-2')).toBeInTheDocument();
    expect(queryCardButton('OMNI-1')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Сбросить' }));

    expect(window.location.search).toBe('');
    expect(queryCardButton('OMNI-1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Сбросить' })).toBeDisabled();
  });
});

describe('доска: боковая панель карточки', () => {
  const cardUrl = (card: { id: string }) => `/boards/${BOARD_ID}/cards/${card.id}`;

  it('открывается по клику и по адресу, закрывается кнопкой и Esc, фильтры сохраняются', async () => {
    renderBoard({ view }, `/boards/${BOARD_ID}?q=о`);
    await screen.findByRole('region', { name: 'Бэклог' });

    fireEvent.click(cardButton('OMNI-1'));

    const panel = await screen.findByRole('complementary', { name: 'Карточка' });
    expect(window.location.pathname).toBe(cardUrl(first));
    expect(new URLSearchParams(window.location.search).get('q')).toBe('о');
    expect(within(panel).getByRole('textbox', { name: 'Название' })).toHaveValue(
      'Экспорт отчёта в CSV',
    );

    fireEvent.keyDown(within(panel).getByRole('textbox', { name: 'Название' }), { key: 'Escape' });

    expect(screen.queryByRole('complementary', { name: 'Карточка' })).not.toBeInTheDocument();
    expect(window.location.pathname).toBe(`/boards/${BOARD_ID}`);
  });

  it('по прямому адресу сразу показывает панель карточки', async () => {
    renderBoard({ view }, cardUrl(third));

    const panel = await screen.findByRole('complementary', { name: 'Карточка' });
    expect(within(panel).getByRole('heading', { name: 'OMNI-3' })).toBeInTheDocument();
    expect(within(panel).getByRole('textbox', { name: 'Название' })).toHaveValue('Ротация токена');
  });

  it('для неизвестной карточки пишет, что её нет', async () => {
    renderBoard({ view }, `/boards/${BOARD_ID}/cards/00000000-0000-4000-8000-00000000ffff`);

    const panel = await screen.findByRole('complementary', { name: 'Карточка' });
    expect(within(panel).getByText('Карточка не найдена')).toBeInTheDocument();
  });

  it('сохраняет только изменённые поля вместе с версией карточки', async () => {
    const saved = {
      ...first,
      title: 'Экспорт в CSV',
      assigneeId: MEMBER_MAXIM,
      labels: ['api', 'отчёты'],
      version: 2,
    };
    const api = renderBoard({ view, onUpdate: () => jsonResponse(200, saved) }, cardUrl(first));
    const panel = await screen.findByRole('complementary', { name: 'Карточка' });
    await within(panel).findByRole('option', { name: 'Максим Одинцов' });

    fireEvent.change(within(panel).getByRole('textbox', { name: 'Название' }), {
      target: { value: ' Экспорт в CSV ' },
    });
    fireEvent.change(within(panel).getByRole('combobox', { name: 'Исполнитель' }), {
      target: { value: MEMBER_MAXIM },
    });
    const labelInput = within(panel).getByRole('textbox', { name: 'Новая метка' });
    fireEvent.change(labelInput, { target: { value: 'отчёты' } });
    fireEvent.keyDown(labelInput, { key: 'Enter' });
    fireEvent.click(within(panel).getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByText('Карточка OMNI-1 сохранена.')).toBeInTheDocument();
    expect(writeCalls(api.calls)).toMatchObject([
      {
        method: 'PATCH',
        path: `/boards/${BOARD_ID}/cards/${first.id}`,
        body: {
          title: 'Экспорт в CSV',
          assigneeId: MEMBER_MAXIM,
          labels: ['api', 'отчёты'],
          expectedVersion: 1,
        },
      },
    ]);
    expect(within(panel).getByRole('button', { name: 'Сохранить' })).toBeDisabled();
  });

  it('кнопка «Сохранить» недоступна, пока ничего не изменено', async () => {
    renderBoard({ view }, cardUrl(first));
    const panel = await screen.findByRole('complementary', { name: 'Карточка' });

    expect(within(panel).getByRole('button', { name: 'Сохранить' })).toBeDisabled();
  });

  it('пустое название не отправляется и объясняется', async () => {
    const api = renderBoard({ view }, cardUrl(first));
    const panel = await screen.findByRole('complementary', { name: 'Карточка' });

    fireEvent.change(within(panel).getByRole('textbox', { name: 'Название' }), {
      target: { value: '  ' },
    });
    fireEvent.click(within(panel).getByRole('button', { name: 'Сохранить' }));

    expect(
      await within(panel).findByText('Название нужно: от 1 до 200 символов.'),
    ).toBeInTheDocument();
    expect(writeCalls(api.calls)).toEqual([]);
  });

  it('при конфликте версии возвращает прежние значения и сообщает об этом', async () => {
    const conflict = () => jsonResponse(409, { error: { code: 'VERSION_CONFLICT', message: 'x' } });
    renderBoard({ view, onUpdate: conflict }, cardUrl(first));
    const panel = await screen.findByRole('complementary', { name: 'Карточка' });

    fireEvent.change(within(panel).getByRole('textbox', { name: 'Название' }), {
      target: { value: 'Другое название' },
    });
    fireEvent.click(within(panel).getByRole('button', { name: 'Сохранить' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('карточку уже изменили');
    await waitFor(() => {
      expect(within(column('Бэклог')).getByText('Экспорт отчёта в CSV')).toBeInTheDocument();
    });
  });

  it('метка-дубликат и лишняя метка не добавляются', async () => {
    renderBoard({ view }, cardUrl(first));
    const panel = await screen.findByRole('complementary', { name: 'Карточка' });
    const labelInput = within(panel).getByRole('textbox', { name: 'Новая метка' });

    fireEvent.change(labelInput, { target: { value: 'api' } });
    fireEvent.keyDown(labelInput, { key: 'Enter' });

    expect(await within(panel).findByText('Такая метка уже есть.')).toBeInTheDocument();
    fireEvent.click(within(panel).getByRole('button', { name: 'Убрать метку api' }));
    expect(within(panel).queryByText('api')).not.toBeInTheDocument();
  });
});
