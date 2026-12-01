import { act, fireEvent, render, screen } from '@testing-library/react';
import { MissingToastProviderError, useToast, type ToastInput } from './toast-context';
import { MAX_VISIBLE_TOASTS, TOAST_DURATION_MS, ToastProvider } from './toast-provider';

function Trigger({ toast }: { readonly toast: ToastInput }) {
  const { showToast } = useToast();
  return (
    <button
      type="button"
      onClick={() => {
        showToast(toast);
      }}
    >
      Показать
    </button>
  );
}

describe('Toast', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('показывает уведомление в области статуса', () => {
    render(
      <ToastProvider>
        <Trigger toast={{ text: 'Тема переключена' }} />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Показать' }));

    expect(screen.getByRole('status')).toHaveTextContent('Тема переключена');
    expect(screen.getByRole('region', { name: 'Уведомления' })).toContainElement(
      screen.getByRole('status'),
    );
  });

  it('ошибка объявляется как alert', () => {
    render(
      <ToastProvider>
        <Trigger toast={{ text: 'Не удалось сохранить', tone: 'danger' }} />
      </ToastProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Показать' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Не удалось сохранить');
  });

  it('закрывается кнопкой', () => {
    render(
      <ToastProvider>
        <Trigger toast={{ text: 'Готово' }} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Показать' }));

    fireEvent.click(screen.getByRole('button', { name: 'Закрыть уведомление' }));

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('исчезает сам через заданное время', () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Trigger toast={{ text: 'Готово' }} />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Показать' }));

    act(() => {
      vi.advanceTimersByTime(TOAST_DURATION_MS - 1);
    });
    expect(screen.getByRole('status')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it(`держит не больше ${String(MAX_VISIBLE_TOASTS)} уведомлений: старые вытесняются`, () => {
    render(
      <ToastProvider>
        <Trigger toast={{ text: 'Сообщение' }} />
      </ToastProvider>,
    );

    for (let index = 0; index < MAX_VISIBLE_TOASTS + 2; index += 1) {
      fireEvent.click(screen.getByRole('button', { name: 'Показать' }));
    }

    expect(screen.getAllByRole('status')).toHaveLength(MAX_VISIBLE_TOASTS);
  });

  it('useToast вне провайдера — типизированная ошибка', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect(() => render(<Trigger toast={{ text: 'x' }} />)).toThrow(MissingToastProviderError);

    consoleError.mockRestore();
  });
});
