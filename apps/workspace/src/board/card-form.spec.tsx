import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { ToastProvider } from '../shared/ui/toast-provider';
import { createAppStore } from '../store/store';
import {
  BOARD_ID,
  COLUMN_BACKLOG,
  createBoardApi,
  DEFAULT_COLUMNS,
  makeBoardView,
  makeCard,
  MEMBERS,
} from '../test/board-fixtures';
import { CardForm } from './card-form';

const card = makeCard(1, COLUMN_BACKLOG, { title: 'Экспорт отчёта в CSV' });

describe('CardForm', () => {
  it('gives the title, description and new label fields a placeholder', () => {
    const api = createBoardApi({ view: makeBoardView(DEFAULT_COLUMNS, [card]) });
    render(
      <Provider store={createAppStore(api.environment)}>
        <ToastProvider>
          <CardForm boardId={BOARD_ID} card={card} members={MEMBERS} onClose={vi.fn()} />
        </ToastProvider>
      </Provider>,
    );

    expect(screen.getByLabelText('Название')).toHaveAttribute(
      'placeholder',
      'Починить экспорт отчёта в CSV',
    );
    expect(screen.getByLabelText('Описание')).toHaveAttribute(
      'placeholder',
      'Что сделать и как проверить результат',
    );
    expect(screen.getByLabelText('Новая метка')).toHaveAttribute('placeholder', 'backend');
  });
});
